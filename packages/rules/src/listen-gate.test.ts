import { expect, test } from 'vitest';
import {
	listen_gate_clear_no,
	listen_gate_request,
	listen_gate_skips,
} from './listen-gate.ts';

test('only a clear no skips the turn; the unsettled band and no answer run it', () => {
	expect(listen_gate_skips({ about_member: 0.05 })).toBe(true);
	expect(
		listen_gate_skips({ about_member: listen_gate_clear_no }),
	).toBe(false);
	expect(listen_gate_skips({ about_member: 0.5 })).toBe(false);
	expect(listen_gate_skips({ about_member: undefined })).toBe(false);
	expect(listen_gate_skips({ about_member: Number.NaN })).toBe(false);
});

test('the check sends the message, who it addresses and the member, and nothing else', () => {
	const turn = {
		message: { from: 'User', content: 'Status, please.' },
		member: {
			name: 'QA',
			role: 'member',
			responsibilities: 'Testing',
		},
		addressed: [
			{ name: 'Lead', role: 'lead', responsibilities: 'Planning' },
		],
	};

	const request = listen_gate_request(turn);

	expect(request.state).toEqual({
		message: turn.message,
		addressed: turn.addressed,
		member: turn.member,
	});
	expect(Object.keys(request.questions)).toEqual([
		'about_member',
		'covered',
	]);
});
