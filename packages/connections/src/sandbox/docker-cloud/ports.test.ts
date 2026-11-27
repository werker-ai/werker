import { expect, test, vi } from 'vitest';
import type { Request } from './api.ts';
import { publish_port } from './ports.ts';

const remote = { name: 'sandboxes/abc' };

const reply = (
	status: number,
	body: { message?: string; number?: number; url?: string },
) => ({
	status,
	etag: null,
	text: JSON.stringify(body),
});

test('a port is published as TCP and Docker’s address for it returned', async () => {
	const call = vi.fn<Request>(async () =>
		reply(201, {
			number: 8080,
			url: 'https://8080-abc.sbx.sandboxes-cloud.docker.com',
		}),
	);

	expect(await publish_port(call, remote, 8080)).toBe(
		'https://8080-abc.sbx.sandboxes-cloud.docker.com',
	);
	expect(call).toHaveBeenCalledExactlyOnceWith(
		'POST',
		'/v1/sandboxes/abc/ports',
		{ body: { port: { number: 8080, protocol: 'tcp' } } },
	);
});

test('a port already published gives the address it has', async () => {
	const call = vi.fn<Request>(async (method) =>
		method === 'POST'
			? reply(409, { message: 'already exists' })
			: reply(200, { number: 3000, url: 'https://3000-abc.example' }),
	);

	expect(await publish_port(call, remote, 3000)).toBe(
		'https://3000-abc.example',
	);
	expect(call).toHaveBeenLastCalledWith(
		'GET',
		'/v1/sandboxes/abc/ports/3000',
	);
});

test('a port Docker refuses, or answers without an address, fails with what Docker said', async () => {
	const refused = vi.fn<Request>(async () =>
		reply(403, { message: 'ports are not allowed' }),
	);

	await expect(publish_port(refused, remote, 80)).rejects.toThrow(
		'publishing port 80 failed: ports are not allowed',
	);

	const empty = vi.fn<Request>(async () =>
		reply(201, { number: 80 }),
	);

	await expect(publish_port(empty, remote, 80)).rejects.toThrow(
		'publishing port 80 failed',
	);
});
