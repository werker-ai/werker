import type { CreationBrief, Shaping } from '@werkerai/domain';
import {
	brief_problems,
	brief_text,
	may_ask,
	next_shaping,
	shaping_mode,
	shaping_tools,
	work_brief_problems,
	work_brief_text,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const brief: CreationBrief = {
	kind: 'workflow',
	name: 'To-do app',
	summary: 'Builds a to-do app in SvelteKit and checks it.',
	parts: ['Build the app', 'Test it'],
	done: ['The app builds.', 'Tasks can be added and ticked off.'],
	assumed: ['Tasks are kept in the browser.'],
};

const question = {
	label: 'Storage',
	question: 'Where are tasks kept?',
	example: null,
	recommended: 'In the browser',
};

test('a brief that can be shown has no problems', () => {
	expect(brief_problems(brief)).toEqual([]);
});

test('a brief needs a name, a summary, parts and what done means', () => {
	expect(
		brief_problems({
			...brief,
			name: ' ',
			summary: '',
			parts: [],
			done: [],
		}),
	).toEqual([
		'The brief needs a name.',
		'The brief needs a summary of what will be made.',
		'List in parts the steps, or the team\u2019s members or teams, in plain words.',
		'Say what done means: at least one line in done that can be checked.',
	]);
});

test('each list of a brief is short lines', () => {
	expect(
		work_brief_problems({
			done: Array.from({ length: 9 }, (_, index) => `Line ${index}`),
			assumed: ['x'.repeat(301)],
		}),
	).toEqual([
		'Keep done to at most 8 lines.',
		'Keep each line in assumed under 300 characters.',
	]);
});

test('what done means and what was assumed read as two lists', () => {
	expect(work_brief_text(brief)).toBe(
		'Done means:\n- The app builds.\n- Tasks can be added and ticked off.\n\nAssumed:\n- Tasks are kept in the browser.',
	);
	expect(work_brief_text({ done: ['It runs.'], assumed: [] })).toBe(
		'Done means:\n- It runs.',
	);
	expect(work_brief_text(null)).toBe('');
});

test('a brief reads as what is made, its parts, and the two lists', () => {
	expect(brief_text(brief)).toBe(
		`Brief for the workflow "To-do app": Builds a to-do app in SvelteKit and checks it.\n\nIt has:\n- Build the app\n- Test it\n\n${work_brief_text(brief)}`,
	);
});

test('a round of questions counts, and a brief keeps the answers it was written from', () => {
	const asked = next_shaping(undefined, {
		kind: 'workflow',
		questions: [question],
	});

	expect(asked).toEqual({ kind: 'workflow', rounds: 1 });

	const answered: Shaping = {
		...asked,
		answered: { questions: [question], answers: ['In the browser'] },
		decision: 'answered',
	};

	expect(next_shaping(answered, { brief })).toEqual({
		kind: 'workflow',
		rounds: 1,
		answered: answered.answered,
		brief,
	});
});

test('a brief written without questions has no answers to change', () => {
	expect(next_shaping(undefined, { brief })).toEqual({
		kind: 'workflow',
		rounds: 0,
		brief,
	});
});

test('a stop for setup keeps the approved brief and the decision', () => {
	const approved: Shaping = {
		kind: 'workflow',
		rounds: 1,
		brief,
		decision: 'approved',
	};

	expect(next_shaping(approved, {})).toEqual(approved);
});

test('a question after the person said to start does not take that back', () => {
	const started: Shaping = {
		kind: 'agent',
		rounds: 1,
		decision: 'start',
	};

	expect(
		next_shaping(started, { kind: 'agent', questions: [question] }),
	).toEqual({ kind: 'agent', rounds: 2, decision: 'start' });
});

test('work is shaped until the person approves or starts, and only where asked for', () => {
	const at = (decision: Shaping['decision']): Shaping => ({
		kind: null,
		rounds: 1,
		...(decision && { decision }),
	});

	expect(shaping_mode(true, undefined)).toBe('shape');
	expect(shaping_mode(true, at('answered'))).toBe('shape');
	expect(shaping_mode(true, at('changed'))).toBe('shape');
	expect(shaping_mode(true, at('approved'))).toBe('start');
	expect(shaping_mode(true, at('start'))).toBe('start');
	expect(shaping_mode(false, undefined)).toBe('start');
});

test('never more than two rounds of questions', () => {
	expect(may_ask(undefined)).toBe(true);
	expect(may_ask({ kind: null, rounds: 1 })).toBe(true);
	expect(may_ask({ kind: null, rounds: 2 })).toBe(false);
});

test('while shaping nothing saves; once started nothing shows a brief', () => {
	const all = { asks: true, factories: true, lookups: true };

	expect(shaping_tools('shape', all)).toEqual([
		'look_up',
		'request_details',
		'propose_brief',
	]);
	expect(shaping_tools('start', all)).toEqual([
		'look_up',
		'define_workflow',
		'define_factory',
		'request_details',
	]);
	expect(
		shaping_tools('shape', {
			asks: false,
			factories: false,
			lookups: false,
		}),
	).toEqual(['propose_brief']);
	expect(
		shaping_tools('start', {
			asks: false,
			factories: false,
			lookups: false,
		}),
	).toEqual(['define_workflow']);
});
