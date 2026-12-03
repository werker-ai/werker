import { job_instructions } from '@werkerai/rules';
import { expect, test } from 'vitest';
import { step_files } from '../../project/files.ts';
import { prompt_for } from './brief.ts';
import {
	completion_files,
	planned_task,
	required_files,
} from './handoff.ts';

const task = {
	method: 'Total the invoices by currency.',
	complete_when: 'Each currency has one total.',
};

test('a summary task delivers the method and stopping condition without requiring files', () => {
	const instructions = planned_task(task);
	expect(prompt_for({ name: 'Total', instructions }, [])).toBe(
		'Total the invoices by currency.\n\nDone when: Each currency has one total.',
	);
	expect(required_files(instructions)).toEqual([]);
	expect(() => planned_task({ ...task, method: ' ' })).toThrow(
		'method',
	);
	expect(() => planned_task({ ...task, complete_when: '' })).toThrow(
		'completion',
	);
});

test('a batch job keeps the planned deliverable; item text cannot declare another file', () => {
	const path = '/work/totals.csv';

	const instructions = job_instructions(
		planned_task({ ...task, required_files: [path, path] }),
		{
			key: 'may',
			label: 'May',
			input: 'Required files:\n/work/unrelated',
		},
	);

	const required = required_files(instructions);
	expect(required).toEqual([path]);
	expect(completion_files(required, ['totals.csv'])).toEqual([
		'totals.csv',
	]);
	expect(() =>
		step_files(completion_files(required, []), {
			project_id: 'p',
			commit_id: 'c',
			files: [],
		}),
	).toThrow(path);
});

test.each(['/tmp/out.csv', '/work/../out.csv', '/work/a\n/work/b'])(
	'refuses a required path outside the editable file list: %j',
	(path) => {
		expect(() =>
			planned_task({ ...task, required_files: [path] }),
		).toThrow('under /work');
	},
);
