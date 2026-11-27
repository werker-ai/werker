import type { GeneratedWorkflow } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	is_search_service,
	picked_kind_problem,
	picks_instructions,
	picks_problems,
	schedule_words,
	type PickedFacts,
} from './picks.ts';

const nothing: PickedFacts = {
	connections: [],
	agents: [],
	workflows: [],
	project: null,
	starter: null,
	kind: null,
	schedule: null,
};

const tavily = { id: 'c-search', name: 'Tavily', search: true };
const github = { id: 'c-git', name: 'GitHub', search: false };

const plan: GeneratedWorkflow = {
	kind: 'agent',
	name: 'Tagger',
	agents: [{ name: 'Tagger', instructions: 'Adds tags.' }],
	steps: [
		{ name: 'Tag', agent: 'Tagger', instructions: 'Add tags.' },
	],
	needs: [],
};

test('a known search service is one; another connection is not', () => {
	expect(
		is_search_service({
			id: 'c',
			adapter: 'http',
			service: 'tavily',
		}),
	).toBe(true);
	expect(is_search_service({ id: 'c', adapter: 'github' })).toBe(
		false,
	);
	expect(is_search_service({ id: 'c', adapter: 'mcp' })).toBe(false);
});

test('a schedule is said in words', () => {
	const at = { minute: 5, hour: 9, weekday: 1, time_zone: 'UTC' };

	expect(schedule_words({ ...at, every: 'hour' })).toBe(
		'every hour at 05 minutes past',
	);
	expect(schedule_words({ ...at, every: 'day' })).toBe(
		'every day at 09:05',
	);
	expect(schedule_words({ ...at, every: 'week' })).toBe(
		'every week on Monday at 09:05',
	);
});

test('nothing picked adds nothing to the instructions', () => {
	expect(picks_instructions(undefined)).toBe('');
	expect(picks_instructions(nothing)).toBe('');
});

test('each pick is an explicit line of the instructions', () => {
	const text = picks_instructions({
		connections: [tavily, github],
		agents: [{ name: 'Link Checker', instructions: 'Checks links.' }],
		workflows: [
			{
				name: 'Weekly report',
				steps: [
					{
						name: 'Collect',
						agent: 'Collector',
						instructions: 'Get it.',
					},
				],
			},
		],
		project: { name: 'todo-app', file_count: 12 },
		starter: null,
		kind: 'workflow',
		schedule: {
			every: 'day',
			minute: 0,
			hour: 9,
			weekday: 1,
			time_zone: 'Europe/London',
		},
	});

	expect(text).toContain('instruction, not a suggestion');
	expect(text).toContain('- Make a workflow. This is decided');
	expect(text).toContain(
		'- Use the connected service "GitHub" (c-git)',
	);
	expect(text).toContain('- Reuse the saved agent "Link Checker"');
	expect(text).toContain(
		'- Reuse the saved workflow "Weekly report"',
	);
	expect(text).toContain('1. Collect (agent "Collector"): Get it.');
	expect(text).toContain(
		'- Work in the existing project "todo-app" (12 files)',
	);
	expect(text).toContain(
		'- The schedule is every day at 09:00 (Europe/London)',
	);
});

test('a search service is preferred, and the planner may say it used another', () => {
	const text = picks_instructions({
		...nothing,
		connections: [tavily],
	});

	expect(text).toContain(
		'- Prefer "Tavily" (c-search) for web search',
	);
	expect(text).toContain('preferred, not required');
	expect(text).toContain('say in assumed which you used and why');
	expect(text).not.toContain('The work must use it');
});

test('a project, saved work or a schedule rules a team out', () => {
	const picked = {
		...nothing,
		project: { name: 'p', file_count: 1 },
	};

	expect(picks_instructions(picked)).toContain('not a team');
	expect(picked_kind_problem(picked, 'factory')).toContain(
		'a project to work in, which a team cannot take',
	);
	expect(picked_kind_problem(picked, 'agent')).toBeNull();
	expect(picked_kind_problem(nothing, 'factory')).toBeNull();
	expect(picked_kind_problem(undefined, 'factory')).toBeNull();
});

test('the kind the person chose is the only one allowed', () => {
	const picked = { ...nothing, kind: 'workflow' } as const;

	expect(picked_kind_problem(picked, 'agent')).toBe(
		'The person chose what is made: a workflow, not an agent. Make a workflow.',
	);
	expect(picked_kind_problem(picked, 'workflow')).toBeNull();
	expect(picks_problems(picked, plan)).toHaveLength(1);
	expect(
		picks_problems(picked, { ...plan, kind: 'workflow' }),
	).toEqual([]);
});

test('a plan must use a picked agent and a picked connection', () => {
	const picked: PickedFacts = {
		...nothing,
		connections: [github, tavily],
		agents: [{ name: 'Link Checker', instructions: '' }],
	};

	const problems = picks_problems(picked, plan);

	expect(problems).toHaveLength(2);
	expect(problems[0]).toContain('saved agent "Link Checker"');
	expect(problems[1]).toContain('"GitHub"');
	expect(problems[1]).toContain('c-git');

	expect(
		picks_problems(picked, {
			...plan,
			agents: [{ name: 'link checker', instructions: '' }],
			steps: [
				{ name: 'Check', agent: 'Link Checker', instructions: 'Go.' },
			],
			needs: [
				{
					ability: 'github_git',
					hosts: [],
					connection: 'c-git',
					service: null,
				},
			],
		}),
	).toEqual([]);
});

test('a plan that leaves a preferred search service out has no problem', () => {
	expect(
		picks_problems({ ...nothing, connections: [tavily] }, plan),
	).toEqual([]);
	expect(picks_problems(undefined, plan)).toEqual([]);
});

const docs_team: NonNullable<PickedFacts['starter']> = {
	name: 'Docs team',
	members: [
		{ role: 'lead', name: 'Editor', responsibilities: 'Plans.' },
		{ role: 'member', name: 'Writer', responsibilities: 'Writes.' },
	],
};

test('a picked starter tells the planner to make a team from it', () => {
	const text = picks_instructions({ ...nothing, starter: docs_team });

	expect(text).toContain(
		'- Make a team with define_factory from the saved starter "Docs team"',
	);
	expect(text).toContain('do not describe another team');
	expect(text).toContain('  - Editor (lead): Plans.');
	expect(text).toContain('  - Writer: Writes.');
	expect(text).not.toContain(
		'Make an agent or a workflow, not a team',
	);
});

test('a picked starter with teams shows each team with its members', () => {
	const text = picks_instructions({
		...nothing,
		starter: {
			name: 'Shop',
			teams: [
				{ name: 'Backend', purpose: 'APIs' },
				{ name: 'Frontend', purpose: '' },
			],
			members: [
				{ role: 'lead', name: 'Head', responsibilities: 'Leads.' },
				{
					role: 'team_lead',
					team: 'Backend',
					name: 'Bea',
					responsibilities: 'APIs.',
				},
				{
					role: 'member',
					team: 'Backend',
					name: 'Bob',
					responsibilities: 'Code.',
				},
				{
					role: 'team_lead',
					team: 'Frontend',
					name: 'Fay',
					responsibilities: 'Pages.',
				},
			],
		},
	});

	expect(text).toContain(
		[
			'  - Head (lead): Leads.',
			'  - Team Backend (APIs):',
			'    - Bea (team lead): APIs.',
			'    - Bob: Code.',
			'  - Team Frontend:',
			'    - Fay (team lead): Pages.',
		].join('\n'),
	);
});

test('with a starter, only a team is made', () => {
	const picked = { ...nothing, starter: docs_team };

	expect(picked_kind_problem(picked, 'factory')).toBeNull();
	expect(picked_kind_problem(picked, 'workflow')).toContain(
		'Make a team with define_factory',
	);
	expect(picks_problems(picked, plan)[0]).toContain(
		'the starter "Docs team"',
	);
});

test('a starter refuses what a team cannot take', () => {
	expect(
		picked_kind_problem(
			{
				...nothing,
				starter: docs_team,
				project: { name: 'todo-app', file_count: 1 },
			},
			'factory',
		),
	).toContain('a project to work in, which a team cannot take');
});
