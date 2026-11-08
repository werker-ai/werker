import { prepare_workflow_request } from '@werkerai/core';
import { expect, test } from 'vitest';

test('prepares instructions without inventing workflow steps', () => {
	expect(
		prepare_workflow_request('  Summarise the support requests.\n'),
	).toEqual({ instructions: 'Summarise the support requests.' });
});

test.each(['', ' ', '\n\t'])(
	'rejects an empty request: %j',
	(instructions) => {
		expect(() => prepare_workflow_request(instructions)).toThrow(
			'Workflow instructions must not be empty.',
		);
	},
);
