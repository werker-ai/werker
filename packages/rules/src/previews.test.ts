import { preview_stale_ms } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { preview_end, type LivePreview } from './previews.ts';

const now = Date.parse('2026-11-27T12:00:00Z');
const at = (ms: number) => new Date(now + ms).toISOString();

const preview = (part: Partial<LivePreview> = {}): LivePreview => ({
	status: 'running',
	stop_requested_at: null,
	expires_at: at(60_000),
	reported_at: at(-10 * 60_000),
	...part,
});

test('a running preview goes on until its time, with no worker reporting', () => {
	expect(preview_end(preview(), now)).toBeNull();
});

test('a preview ends when its time runs out', () => {
	expect(preview_end(preview({ expires_at: at(0) }), now)).toBe(
		'expired',
	);
	expect(
		preview_end(
			preview({ status: 'queued', expires_at: at(-1) }),
			now,
		),
	).toBe('expired');
});

test('a person’s stop ends it whatever its status, before anything else', () => {
	for (const status of ['queued', 'installing', 'running'] as const)
		expect(
			preview_end(
				preview({
					status,
					stop_requested_at: at(-1000),
					expires_at: at(-1),
				}),
				now,
			),
		).toBe('stopped');
});

test.each(['sandbox', 'installing', 'starting'] as const)(
	'a preview being started (%s) is lost once its worker stops reporting',
	(status) => {
		expect(
			preview_end(
				preview({ status, reported_at: at(-preview_stale_ms) }),
				now,
			),
		).toBeNull();
		expect(
			preview_end(
				preview({ status, reported_at: at(-preview_stale_ms - 1) }),
				now,
			),
		).toBe('lost');
	},
);

test('a preview waiting for a worker is not lost: it waits', () => {
	expect(
		preview_end(
			preview({ status: 'queued', reported_at: at(-3_600_000) }),
			now,
		),
	).toBeNull();
});
