import type { CreationBrief } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	lookup_instructions,
	shaping_instructions,
} from './shaping-brief.ts';

const brief: CreationBrief = {
	kind: 'workflow',
	name: 'To-do app',
	summary: 'Builds a to-do app.',
	parts: ['Build', 'Test'],
	done: ['The app builds.'],
	assumed: [],
};

const told = (
	shaped: Parameters<typeof shaping_instructions>[0]['shaped'],
	teams = true,
) => shaping_instructions({ shaped, teams, sources: [] });

test('shaping asks one round with recommendations, then a brief, and saves nothing', () => {
	const text = told({ mode: 'shape' });

	expect(text).toContain('You may ask one round of questions now.');
	expect(text).toContain('two to 4 questions, never more');
	expect(text).toContain('recommended: the answer you would choose');
	expect(text).toContain('call propose_brief once');
	expect(text).toContain('an agent, a workflow or a team');
	expect(text).not.toContain('define_workflow');
	expect(text).not.toContain('define_factory');
});

test('a second round is only for something genuinely new, and there is no third', () => {
	expect(
		told({ mode: 'shape', shaping: { kind: null, rounds: 1 } }),
	).toContain(
		'Ask a second, last round only if their answers opened something genuinely new',
	);

	const last = told({
		mode: 'shape',
		shaping: { kind: null, rounds: 2 },
	});

	expect(last).toContain('Do not ask again');
	expect(last).not.toContain(
		'recommended: the answer you would choose',
	);
	expect(last).toContain('it ends when you call propose_brief');
});

test('an approved brief is saved as it says, with its lists kept', () => {
	const text = told({
		mode: 'start',
		shaping: {
			kind: 'workflow',
			rounds: 1,
			brief,
			decision: 'approved',
		},
	});

	expect(text).toContain('The person approved this brief.');
	expect(text).toContain('Brief for the workflow "To-do app"');
	expect(text).toContain('Done means:\n- The app builds.');
	expect(text).not.toContain('Also give done');
});

test('just do it now accepts the recommendations and saves with what done means', () => {
	const text = told({
		mode: 'start',
		shaping: { kind: 'agent', rounds: 1, decision: 'start' },
	});

	expect(text).toContain('The person chose to start now');
	expect(text).toContain('Also give done');
	expect(text).toContain('call define_factory once instead');
});

test('a run queued without shaping plans at once', () => {
	const text = told({ mode: 'start' }, false);

	expect(text).toContain('Plan from the description at once');
	expect(text).toContain('call request_details once instead');
	expect(text).not.toContain('define_factory');
});

test('lookups are offered only with a source, and never by default', () => {
	expect(lookup_instructions([])).toBe('');

	const text = lookup_instructions([
		{
			id: 'c1',
			name: 'Tavily',
			adapter: 'http',
			how: 'web_search: POST /search with {"query": "..."}',
		},
	]);

	expect(text).toContain('Do not look anything up by default.');
	expect(text).toContain(
		'- c1: Tavily (http). web_search: POST /search with {"query": "..."}',
	);
});
