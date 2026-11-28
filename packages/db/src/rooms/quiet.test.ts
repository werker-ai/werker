import { expect, test } from 'vitest';
import { is_quiet } from './quiet.ts';

test('the marker, padded the ways models pad it, counts as quiet', () => {
	for (const report of [
		'(quiet)',
		'Exactly (quiet)',
		'exactly (quiet)',
		'quiet: nothing to add.',
		'  (Quiet) ',
		'Quiet — the latest messages are the frontend lead confirming the route to the backend and QA leads; nothing falls to me.',
	]) {
		expect(is_quiet(report), report).toBe(true);
	}
});

test('a real reply is posted, even one that mentions being quiet', () => {
	expect(is_quiet('The API is ready; tests pass.')).toBe(false);
	expect(
		is_quiet(
			'I kept quiet earlier, but the schema change breaks the frontend form: it still sends due_date as a string.',
		),
	).toBe(false);
});
