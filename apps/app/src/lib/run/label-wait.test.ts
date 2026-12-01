import { outcome_label_timeout_ms } from '@werkerai/rules';
import { expect, test } from 'vitest';
import { label_wait_ms } from './label-wait.js';

const finished_at = '2026-11-29T19:04:06.000Z';
const at = Date.parse(finished_at);

test('waits out the label time limit after a run stops', () => {
	expect(label_wait_ms(finished_at, at)).toBe(
		outcome_label_timeout_ms + 1000,
	);
	expect(label_wait_ms(finished_at, at + 10_000)).toBe(
		outcome_label_timeout_ms - 9000,
	);
});

test('no wait for a run that stopped long ago or has not stopped', () => {
	expect(label_wait_ms(finished_at, at + 60_000)).toBeNull();
	expect(label_wait_ms(null, at)).toBeNull();
});
