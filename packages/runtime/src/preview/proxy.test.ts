import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import {
	createServer,
	request,
	type OutgoingHttpHeaders,
	type Server,
} from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
	found_node,
	preview_ports,
	proxy_port,
	proxy_script,
	unproxied_note,
	without_proxy,
} from './proxy.ts';

const plan = {
	source: 'file' as const,
	install: null,
	start: 'npm run dev',
	port: 5173,
	assumed: null,
};

test('publishes the proxy’s port when the sandbox has node', () => {
	expect(preview_ports(5173, true)).toEqual({
		published: proxy_port,
		proxy: proxy_port,
	});
	expect(preview_ports(proxy_port, true)).toEqual({
		published: proxy_port + 1,
		proxy: proxy_port + 1,
	});
});

test('publishes the app’s own port without node', () => {
	expect(preview_ports(5173, false)).toEqual({
		published: 5173,
		proxy: null,
	});
	expect(found_node('node\n')).toBe(true);
	expect(found_node('none\n')).toBe(false);
});

test('says a host check could block an address with no proxy', () => {
	expect(without_proxy(plan).assumed).toBe(unproxied_note);
	expect(
		without_proxy({ ...plan, assumed: 'Assumed a site.' }).assumed,
	).toBe(`Assumed a site. ${unproxied_note}`);
});

const dir = mkdtempSync(join(tmpdir(), 'werker-proxy-'));

test('the proxy script is valid JavaScript', () => {
	const path = join(dir, 'check.cjs');

	writeFileSync(path, proxy_script(5173, proxy_port));
	expect(() =>
		execFileSync(process.execPath, ['--check', path]),
	).not.toThrow();
});

/** A free port on this machine. */
async function free_port() {
	const probe = createServer();

	probe.listen(0, '127.0.0.1');
	await once(probe, 'listening');

	// SAFETY: a server listening on a TCP port has an AddressInfo address.
	const { port } = probe.address() as AddressInfo;

	probe.close();

	return port;
}

let app: Server;
let app_port = 0;
let listen = 0;
let proxy: ReturnType<typeof spawn>;

// A server that, like Vite, answers only its own host name and origin.
beforeAll(async () => {
	app_port = await free_port();
	listen = await free_port();

	const local = `localhost:${app_port}`;

	app = createServer((req, res) => {
		if (req.headers.host !== local) {
			res.writeHead(403).end('Blocked request.');

			return;
		}

		res.end(`hello ${req.headers.origin ?? 'no origin'}`);
	});
	app.on('upgrade', (req, socket) => {
		const allowed =
			req.headers.host === local &&
			req.headers.origin === `http://${local}`;

		socket.end(
			allowed
				? 'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nupgraded'
				: 'HTTP/1.1 403 Forbidden\r\n\r\n',
		);
	});
	app.listen(app_port, '127.0.0.1');
	await once(app, 'listening');

	const path = join(dir, 'proxy.cjs');

	writeFileSync(path, proxy_script(app_port, listen));
	proxy = spawn(process.execPath, [path], { stdio: 'pipe' });
	await once(proxy.stdout!, 'data');
});

afterAll(() => {
	proxy?.kill();
	app?.close();
});

/** One request to the proxy with another site's host name. */
function foreign(origin?: string) {
	return new Promise<{ status: number; body: string }>(
		(done, fail) => {
			const headers: OutgoingHttpHeaders = {
				host: '5173-abc.sbx.example.com',
			};

			if (origin) headers.origin = origin;

			const asked = request({
				host: '127.0.0.1',
				port: listen,
				headers,
			});

			asked.on('response', async (reply) => {
				let body = '';

				for await (const chunk of reply) body += String(chunk);
				done({ status: reply.statusCode ?? 0, body });
			});
			asked.on('error', fail);
			asked.end();
		},
	);
}

test('a request with a foreign host name reaches the app', async () => {
	expect((await foreign()).status).toBe(200);
	expect(await foreign('https://5173-abc.sbx.example.com')).toEqual({
		status: 200,
		body: `hello http://localhost:${app_port}`,
	});
});

test('a WebSocket upgrade with a foreign host and origin reaches the app', async () => {
	const socket = connect(listen, '127.0.0.1');

	socket.write(
		'GET /hmr HTTP/1.1\r\nHost: 5173-abc.sbx.example.com\r\nOrigin: https://5173-abc.sbx.example.com\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
	);

	let text = '';

	for await (const chunk of socket) text += String(chunk);
	expect(text).toMatch(/^HTTP\/1\.1 101 /);
	expect(text).toContain('upgraded');
});
