import type { Shaping } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	chosen_answer,
	initial_choice,
	offered_answers,
	other_pick,
	shaping_stage,
} from './shaping.ts';

const storage = {
	label: 'Storage',
	question: 'Where are tasks kept?',
	example: null,
	recommended: 'In the browser',
	options: ['In a database'],
};

const repository = {
	label: 'Repository',
	question: 'Which repository?',
	example: 'owner/repo',
};

const shaping = (decision?: Shaping['decision']): Shaping => ({
	kind: 'workflow',
	rounds: 1,
	...(decision && { decision }),
});

const brief = {
	kind: 'workflow' as const,
	name: 'To-do app',
	summary: 'Builds it.',
	parts: ['Build'],
	done: ['It builds.'],
	assumed: [],
};

test('shaping starts at understanding, before anything was asked', () => {
	const at = { questions: 0, shaping: null, saved: false };

	expect(shaping_stage('queued', at)).toBe(1);
	expect(shaping_stage('running', at)).toBe(1);
});

test('waiting on questions is stage 2, on the brief stage 3', () => {
	expect(
		shaping_stage('needs_input', {
			questions: 3,
			shaping: shaping(),
			saved: false,
		}),
	).toBe(2);
	expect(
		shaping_stage('needs_input', {
			questions: 0,
			shaping: { ...shaping(), brief },
			saved: false,
		}),
	).toBe(3);
});

test('after answers the brief is being written; after approval the work starts', () => {
	const working = (decision: Shaping['decision']) =>
		shaping_stage('running', {
			questions: 0,
			shaping: shaping(decision),
			saved: false,
		});

	expect(working('answered')).toBe(3);
	expect(working('changed')).toBe(3);
	expect(working('approved')).toBe(4);
	expect(working('start')).toBe(4);
});

test('a stop for setup after approval, and saved work, are the last stage', () => {
	expect(
		shaping_stage('needs_input', {
			questions: 0,
			shaping: { ...shaping('approved'), brief },
			saved: false,
		}),
	).toBe(4);
	expect(
		shaping_stage('running', {
			questions: 0,
			shaping: null,
			saved: true,
		}),
	).toBe(4);
});

test('a question starts with its recommended answer picked', () => {
	expect(offered_answers(storage)).toEqual([
		'In the browser',
		'In a database',
	]);

	const choice = initial_choice(storage);

	expect(choice).toEqual({ pick: '0', other: '' });
	expect(chosen_answer(storage, choice)).toBe('In the browser');
});

test('a question that offers nothing starts as free text', () => {
	const choice = initial_choice(repository);

	expect(choice).toEqual({ pick: other_pick, other: '' });
	expect(chosen_answer(repository, choice)).toBe('');
	expect(
		chosen_answer(repository, { pick: other_pick, other: ' a/b ' }),
	).toBe('a/b');
});

test('an earlier answer is picked again when the person comes back to change it', () => {
	expect(initial_choice(storage, 'In a database')).toEqual({
		pick: '1',
		other: '',
	});
	expect(initial_choice(storage, 'On paper')).toEqual({
		pick: other_pick,
		other: 'On paper',
	});
});
