/**
 * The sandbox gateway: a small Node program (built-ins only) run in a
 * container next to the sandboxes, on the operator's host. Sandboxes
 * are on an internal network where the gateway is the only thing they
 * can reach. It does two things:
 *
 * - Forward proxy (CONNECT and plain HTTP) to hosts on the allowlist
 *   (`WERKER_ALLOWED_HOSTS`, comma-separated; `.example.com` also
 *   allows subdomains). Everything else is refused.
 * - Key references: `/v1/connections/<connection id>/<path>` with the
 *   run's `x-werker-run-id` and `x-werker-run-token` headers is
 *   forwarded to that connection's API with its key added. Keys come
 *   from the run's grant file in /run/grants (tmpfs), written by the
 *   worker when the run starts and removed when it ends; a sandbox
 *   never sees them.
 */
export const gateway_script = String.raw`
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const port = Number(process.env.WERKER_GATEWAY_PORT || 8080);
const grants_dir = process.env.WERKER_GRANTS_DIR || '/run/grants';
const allowed = (process.env.WERKER_ALLOWED_HOSTS || '')
	.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const allows = (host) => {
	host = host.toLowerCase();
	return allowed.some((rule) =>
		rule.startsWith('.') ? host.endsWith(rule) || host === rule.slice(1) : host === rule);
};

// Logs why a key request was refused; never a key or token.
const refused = (run_id, reason) => { console.log('refused ' + (run_id || '-') + ': ' + reason); return null; };

function grant_for(req) {
	const run_id = String(req.headers['x-werker-run-id'] || '');
	const token = String(req.headers['x-werker-run-token'] || '');
	if (!/^[0-9a-f-]{36}$/.test(run_id) || !token) return refused(run_id, 'missing run id or token');
	let grant;
	try { grant = JSON.parse(fs.readFileSync(grants_dir + '/' + run_id + '.json', 'utf8')); }
	catch (error) { return refused(run_id, 'no grant (' + error.code + ')'); }
	const a = Buffer.from(grant.token), b = Buffer.from(token);
	return a.length === b.length && crypto.timingSafeEqual(a, b) ? grant : refused(run_id, 'wrong token');
}

function refuse(res, status, message) {
	res.writeHead(status, { 'content-type': 'text/plain' });
	res.end(message + '\n');
}

async function forward_with_key(req, res) {
	const match = /^\/v1\/connections\/([0-9a-f-]{36})(\/.*)?$/.exec(req.url);
	const grant = grant_for(req);
	const connection = match && grant && grant.connections[match[1]];
	if (grant && !connection) refused(req.headers['x-werker-run-id'], 'connection not granted');
	if (!connection || connection.git) return refuse(res, 403, 'unknown run, token or connection');
	const path = match[2] || '/';
	if (path.startsWith('//') || /[\\\r\n]/.test(path)) return refuse(res, 403, 'invalid connection path');
	const target = new URL(connection.origin + path);
	if (target.origin !== new URL(connection.origin).origin) return refuse(res, 403, 'invalid connection origin');
	const headers = { ...req.headers };
	for (const name of ['host', 'x-werker-run-id', 'x-werker-run-token', 'authorization', 'connection', 'content-length'])
		delete headers[name];
	headers.authorization = 'Bearer ' + connection.key;
	const body = await new Promise((resolve) => {
		const parts = []; req.on('data', (p) => parts.push(p)); req.on('end', () => resolve(Buffer.concat(parts)));
	});
	try {
		const upstream = await fetch(target, {
			method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
			redirect: 'manual', signal: AbortSignal.timeout(60_000),
		});
		if (upstream.status >= 300 && upstream.status < 400) {
			await upstream.body?.cancel();
			return refuse(res, 502, 'upstream redirect refused');
		}
		if (!upstream.ok) {
			await upstream.body?.cancel();
			return refuse(res, upstream.status, 'upstream request failed');
		}
		const out = {};
		upstream.headers.forEach((value, name) => {
			if (['content-type', 'cache-control'].includes(name)) out[name] = value;
		});
		res.writeHead(upstream.status, out);
		res.end(Buffer.from(await upstream.arrayBuffer()));
	} catch {
		refuse(res, 502, 'upstream failed');
	}
}

// Only Git's smart HTTP operations, never an arbitrary GitHub web/API URL.
async function forward_git(req, res) {
	const match = /^\/v1\/git\/([0-9a-f-]{36})\/([a-z\d-]+)\/([a-z\d_.-]+)\.git\/(info\/refs|git-upload-pack|git-receive-pack)(\?[^#]*)?$/i.exec(req.url);
	const grant = grant_for(req);
	const connection = match && grant && grant.connections[match[1]];
	if (!connection?.git) return refuse(res, 403, 'Git connection not granted');
	if (!Number.isFinite(connection.git.expires_at) || connection.git.expires_at <= Date.now())
		return refuse(res, 403, 'Git grant expired');
	const repository = match[2] + '/' + match[3];
	if (['.', '..'].includes(match[3])) return refuse(res, 403, 'invalid repository');
	const selected = connection.git.repositories;
	if (selected.length && !selected.some((repo) => repo.toLowerCase() === repository.toLowerCase()))
		return refuse(res, 403, 'repository not granted');
	const operation = match[4];
	const query = new URLSearchParams(match[5] || '');
	if (operation === 'info/refs') {
		if (req.method !== 'GET' || [...query].length !== 1 || !['git-upload-pack', 'git-receive-pack'].includes(query.get('service')))
			return refuse(res, 403, 'invalid Git discovery');
	} else if (req.method !== 'POST' || [...query].length) return refuse(res, 403, 'invalid Git operation');
	const origin = new URL(connection.git.origin);
	if (!['https:', 'http:'].includes(origin.protocol) || origin.username || origin.password)
		return refuse(res, 403, 'invalid Git origin');
	const target = new URL('/' + repository + '.git/' + operation + (match[5] || ''), origin);
	const controller = new AbortController();
	const abort = () => controller.abort();
	req.on('aborted', abort);
	res.on('close', abort);
	try {
		const headers = {
			authorization: 'Basic ' + Buffer.from('x-access-token:' + connection.key).toString('base64'),
			'user-agent': 'git/werker',
			'accept': '*/*',
		};
		if (req.headers['git-protocol']) headers['git-protocol'] = req.headers['git-protocol'];
		if (req.method === 'POST') headers['content-type'] = 'application/x-' + operation + '-request';
		const upstream = await fetch(target, {
			method: req.method, headers, redirect: 'manual',
			...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}),
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)]),
		});
		if (!upstream.ok) {
			await upstream.body?.cancel();
			return refuse(res, upstream.status >= 300 && upstream.status < 400 ? 502 : upstream.status, 'Git upstream request failed');
		}
		const type = 'application/x-' + (operation === 'info/refs' ? query.get('service') + '-advertisement' : operation + '-result');
		if (upstream.headers.get('content-type')?.split(';')[0] !== type) {
			await upstream.body?.cancel();
			return refuse(res, 502, 'invalid Git upstream response');
		}
		res.writeHead(upstream.status, { 'content-type': type, 'cache-control': 'no-cache' });
		if (!upstream.body) return res.end();
		const body = Readable.fromWeb(upstream.body);
		body.on('error', () => res.destroy());
		body.pipe(res);
	} catch {
		if (!res.headersSent) refuse(res, 502, 'Git upstream failed');
		else res.destroy();
	}
}

const server = http.createServer((req, res) => {
	// Some clients (busybox wget) ignore NO_PROXY and send requests for
	// the gateway itself as proxy requests; treat those as direct.
	if (/^http:\/\/werker-gateway(:8080)?\//.test(req.url)) {
		const own = new URL(req.url);
		req.url = own.pathname + own.search;
	}
	if (req.url.startsWith('/v1/connections/')) return void forward_with_key(req, res);
	if (req.url.startsWith('/v1/git/')) return void forward_git(req, res);
	if (req.url === '/health') return refuse(res, 200, 'ok');
	let target;
	try { target = new URL(req.url); } catch { return refuse(res, 400, 'not a proxy request'); }
	if (target.protocol !== 'http:' || !allows(target.hostname)) return refuse(res, 403, 'host not allowed: ' + target.hostname);
	const upstream = http.request(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (up) => {
		res.writeHead(up.statusCode || 502, up.headers); up.pipe(res);
	});
	upstream.on('error', () => refuse(res, 502, 'upstream failed'));
	req.pipe(upstream);
});

server.on('connect', (req, socket, head) => {
	const [host, port] = String(req.url).split(':');
	if (!host || !allows(host)) {
		socket.end('HTTP/1.1 403 Forbidden\r\n\r\nhost not allowed: ' + host + '\n');
		return;
	}
	const upstream = net.connect(Number(port) || 443, host, () => {
		socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
		upstream.write(head); upstream.pipe(socket); socket.pipe(upstream);
	});
	upstream.on('error', () => socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'));
	socket.on('error', () => upstream.destroy());
});

server.listen(port, () => console.log('werker gateway on ' + server.address().port + '; allowed: ' + (allowed.join(',') || 'none')));
`;
