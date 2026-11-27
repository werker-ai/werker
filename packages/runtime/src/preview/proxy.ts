import type { PreviewPlan } from '@werkerai/domain';

/**
 * The port the preview's proxy listens on, and the one published when
 * the proxy is used. Fixed, and far from the ports dev servers pick.
 */
export const proxy_port = 47_381;

/** Where the proxy and what it prints are kept in the sandbox. */
export const proxy_paths = {
	// `.cjs`: a project's package.json may say its `.js` files are modules.
	script: '/work/.werker/preview-proxy.cjs',
	log: '/work/.werker/preview-proxy.log',
	pid: '/work/.werker/preview-proxy.pid',
} as const;

/** Which port a preview publishes, and the proxy's port when there is one. */
export type PreviewPorts = {
	/** The port the provider's address is asked for. */
	published: number;
	/** The proxy's port; null when the app's own port is published. */
	proxy: number | null;
};

/**
 * The ports for a project listening on `app_port`: through the proxy
 * when the sandbox has node, else the app's own port.
 */
export function preview_ports(
	app_port: number,
	has_node: boolean,
): PreviewPorts {
	if (!has_node) return { published: app_port, proxy: null };

	const proxy = app_port === proxy_port ? proxy_port + 1 : proxy_port;

	return { published: proxy, proxy };
}

/** Prints `node` when the sandbox has node. */
export const node_check_command =
	'command -v node >/dev/null 2>&1 && echo node || echo none';

/** Whether `node_check_command` found node. */
export const found_node = (stdout: string) =>
	stdout.trim() === 'node';

/** Starts the proxy in /work and leaves it running, as the project is. */
export const proxy_launch_command = `cd /work && { nohup node ${proxy_paths.script} > ${proxy_paths.log} 2>&1 & echo $! > ${proxy_paths.pid}; }`;

/** What a plan says about its address when no proxy is in front of it. */
export const unproxied_note =
	'The sandbox has no node, so the project’s own port is published: a dev server that checks the host name it is reached at may refuse the address.';

/** The plan as the person sees it when no proxy is used. */
export function without_proxy(plan: PreviewPlan): PreviewPlan {
	const assumed = plan.assumed
		? `${plan.assumed} ${unproxied_note}`
		: unproxied_note;

	return { ...plan, assumed };
}

/**
 * A reverse proxy in plain Node (http and net only). It listens on
 * 0.0.0.0:`listen` and forwards every request, WebSocket upgrades
 * included, to 127.0.0.1:`app` in the same sandbox, with `Host` set
 * to `localhost:<app>` and `Origin`, when sent, to
 * `http://localhost:<app>`: dev servers that check either (Vite since
 * 5.4.12) then see a name they allow. Bodies are streamed both ways.
 * A redirect to the local address is made relative, so it stays on
 * the provider's address.
 */
export function proxy_script(app: number, listen: number) {
	return `'use strict';
const http = require('http');
const net = require('net');
const app = ${app};
const local = 'localhost:' + app;
const origin = 'http://' + local;

function rewritten(raw) {
	const out = [];
	for (let i = 0; i < raw.length; i += 2) {
		const name = raw[i].toLowerCase();
		if (name === 'host') out.push(raw[i], local);
		else if (name === 'origin') out.push(raw[i], origin);
		else out.push(raw[i], raw[i + 1]);
	}
	return out;
}

function as_object(raw) {
	const headers = {};
	for (let i = 0; i < raw.length; i += 2) {
		const name = raw[i].toLowerCase();
		const value = raw[i + 1];
		if (headers[name] === undefined) headers[name] = value;
		else if (Array.isArray(headers[name])) headers[name].push(value);
		else headers[name] = [headers[name], value];
	}
	return headers;
}

const server = http.createServer((req, res) => {
	const upstream = http.request({
		host: '127.0.0.1',
		port: app,
		method: req.method,
		path: req.url,
		headers: as_object(rewritten(req.rawHeaders)),
	});
	upstream.on('response', (reply) => {
		const headers = reply.headers;
		const location = headers.location;
		if (location && location.startsWith(origin)) headers.location = location.slice(origin.length) || '/';
		res.writeHead(reply.statusCode, reply.statusMessage, headers);
		reply.pipe(res);
	});
	upstream.on('error', () => {
		if (!res.headersSent) {
			res.writeHead(502, { 'content-type': 'text/plain' });
			res.end('The project did not answer on port ' + app + '.');
		} else res.destroy();
	});
	req.on('aborted', () => upstream.destroy());
	req.pipe(upstream);
});

server.on('upgrade', (req, socket, head) => {
	const upstream = net.connect(app, '127.0.0.1', () => {
		const raw = rewritten(req.rawHeaders);
		let text = req.method + ' ' + req.url + ' HTTP/' + req.httpVersion + '\\r\\n';
		for (let i = 0; i < raw.length; i += 2) text += raw[i] + ': ' + raw[i + 1] + '\\r\\n';
		upstream.write(text + '\\r\\n');
		if (head && head.length) upstream.write(head);
		upstream.pipe(socket);
		socket.pipe(upstream);
	});
	upstream.on('error', () => socket.destroy());
	socket.on('error', () => upstream.destroy());
});

server.listen(${listen}, '0.0.0.0', () => {
	console.log('Forwarding 0.0.0.0:${listen} to 127.0.0.1:' + app + ' as ' + local + '.');
});
`;
}
