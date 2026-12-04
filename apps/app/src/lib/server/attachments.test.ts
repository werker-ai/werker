import { attachment_mb } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { limit_body } from './attachments.ts';

const consume = async (request: Request) =>
	new Response(await request.arrayBuffer());

const limit = async () => attachment_mb;

test('refuses a declared oversized body before reading', async () => {
	const next = vi.fn(consume);

	const request = new Request('http://localhost', {
		method: 'POST',
		body: 'a',
		headers: { 'content-length': String(attachment_mb + 1) },
	});

	expect((await limit_body(request, limit, next)).status).toBe(413);
	expect(next).not.toHaveBeenCalled();
});

test('counts successive chunks even without Content-Length', async () => {
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			controller.enqueue(new Uint8Array(attachment_mb));
			controller.enqueue(new Uint8Array(1));
			controller.close();
		},
	});

	const init = { method: 'POST', body, duplex: 'half' } as const;
	expect(
		(
			await limit_body(
				new Request('http://localhost', init),
				limit,
				consume,
			)
		).status,
	).toBe(413);
});

test('a small body arrives unchanged without reading the limits', async () => {
	const settings = vi.fn(limit);

	const response = await limit_body(
		new Request('http://localhost', { method: 'POST', body: 'abc' }),
		settings,
		consume,
	);

	expect(await response.text()).toBe('abc');
	expect(settings).not.toHaveBeenCalled();
});
