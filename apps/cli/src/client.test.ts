import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { Client } from './client.ts';
import { exit_codes } from './failure.ts';

let server: Server | undefined;

afterEach(() => server?.close());

type Seen = {
	url: string | undefined;
	headers: Record<string, string | string[] | undefined>;
	body: string;
};

/** A server that answers everything the same way. */
async function answering(
	status: number,
	body: string,
	headers: Record<string, string> = { 'werker-api-version': '1' },
) {
	const seen: Seen[] = [];

	server = createServer((request, response) => {
		let sent = '';

		request.on('data', (chunk) => (sent += chunk));
		request.on('end', () => {
			seen.push({
				url: request.url,
				headers: request.headers,
				body: sent,
			});
			response.writeHead(status, headers).end(body);
		});
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');

	// SAFETY: a server listening on a port has an AddressInfo.
	const address = server.address() as AddressInfo;

	const client = new Client({
		url: `http://127.0.0.1:${address.port}`,
		key: 'wk_key',
	});

	return { client, seen };
}

test('an operation is called with the key and what it takes', async () => {
	const { client, seen } = await answering(200, '{"run_id":"r"}');

	expect(
		await client.call('runs.start', { description: 'Hi' }),
	).toEqual({ run_id: 'r' });
	expect(seen[0]).toMatchObject({
		url: '/api/v1/runs.start',
		headers: {
			authorization: 'Bearer wk_key',
			'werker-client': 'cli',
		},
		body: '{"description":"Hi"}',
	});
});

test.each([
	['unauthorized', exit_codes.refused],
	['refused', exit_codes.refused],
	['invalid', exit_codes.usage],
	['conflict', exit_codes.failed],
])('%s is told in the server’s words', async (reason, code) => {
	const { client } = await answering(
		400,
		JSON.stringify({ error: { reason, message: 'In words.' } }),
	);

	await expect(client.call('runs.get')).rejects.toMatchObject({
		message: 'In words.',
		code,
	});
});

test('a failure that is not JSON is told by its status', async () => {
	const { client } = await answering(502, '<html>');

	await expect(client.call('runs.get')).rejects.toThrow(
		'Werker answered 502.',
	);
});

test.each([
	['2', 'Update the CLI'],
	['0', 'Update that Werker'],
])('API version %s is not used', async (version, message) => {
	const { client } = await answering(200, '{}', {
		'werker-api-version': version,
	});

	await expect(client.call('runs.get')).rejects.toThrow(message);
});

test('something else at the address is not taken for a Werker', async () => {
	const { client } = await answering(200, '<html>', {});

	await expect(client.call('runs.get')).rejects.toThrow(
		'did not answer as a Werker',
	);
});

test('a redirect is not followed, so the key goes nowhere else', async () => {
	const { client, seen } = await answering(302, '', {
		location: '/elsewhere',
	});

	await expect(client.call('runs.get')).rejects.toThrow(
		'Could not reach',
	);
	expect(seen).toHaveLength(1);
});

test('a Werker that cannot be reached is named', async () => {
	const client = new Client({ url: 'http://127.0.0.1:1', key: 'k' });

	await expect(client.call('runs.get')).rejects.toThrow(
		'Could not reach http://127.0.0.1:1',
	);
});
