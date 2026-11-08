import { expect, test } from 'vitest';
import { has_workflow_instructions } from '@werker/rules';

test.each(['', ' ', '\n\t'])(
	'rejects blank workflow instructions: %j',
	(instructions) => {
		expect(has_workflow_instructions({ instructions })).toBe(false);
	},
);

test('accepts a description of the work', () => {
	expect(
		has_workflow_instructions({
			instructions: 'Summarise the weekly support requests.',
		}),
	).toBe(true);
});
