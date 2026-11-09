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
	if (!connection) return refuse(res, 403, 'unknown run, token or connection');
	const headers = { ...req.headers };
	for (const name of ['host', 'x-werker-run-id', 'x-werker-run-token', 'authorization', 'connection', 'content-length'])
		delete headers[name];
	headers.authorization = 'Bearer ' + connection.key;
	const body = await new Promise((resolve) => {
		const parts = []; req.on('data', (p) => parts.push(p)); req.on('end', () => resolve(Buffer.concat(parts)));
	});
	try {
		const upstream = await fetch(connection.origin + (match[2] || '/'), {
			method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
		});
		const out = {};
		upstream.headers.forEach((value, name) => {
			if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(name)) out[name] = value;
		});
		res.writeHead(upstream.status, out);
		res.end(Buffer.from(await upstream.arrayBuffer()));
	} catch (error) {
		refuse(res, 502, 'upstream failed: ' + error.message);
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

server.listen(port, () => console.log('werker gateway on ' + port + '; allowed: ' + (allowed.join(',') || 'none')));
`;
