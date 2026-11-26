import { expect, test } from 'vitest';
import { image_state } from './image-state.ts';

test('nothing is probed without a sandbox provider', () => {
	expect(
		image_state({ probing: false, probe_error: null }, false),
	).toBe('off');
});

test('a probe that is due shows before an earlier failure', () => {
	expect(
		image_state({ probing: true, probe_error: 'pull failed' }, true),
	).toBe('probing');
});

test('a failed probe and a finished one are told apart', () => {
	expect(
		image_state({ probing: false, probe_error: 'pull failed' }, true),
	).toBe('failed');
	expect(
		image_state({ probing: false, probe_error: null }, true),
	).toBe('probed');
});
