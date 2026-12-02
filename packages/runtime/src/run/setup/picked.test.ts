import * as db_api from '@werkerai/db';
import type { RunPicks } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { generate_instructions } from '../../workflow/generate/brief.ts';
import { run_picked, started_now } from './picked.ts';
import type { RunScope } from '../scope.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_picks: vi.fn(),
	get_factory_starter: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const scope = { db: {}, workspace_id: 'workspace' } as RunScope;

const picks: RunPicks = {
	connections: [
		{ id: 'c-search', name: 'Tavily' },
		{ id: 'c-gone', name: 'Removed since' },
	],
	agents: [{ id: 'a1', name: 'Old name' }],
	workflows: [],
	project: { id: 'p1', name: 'todo-app' },
	starter: null,
	kind: 'agent',
	now: true,
	schedule: null,
};

test('a run with no picks, or one that plans nothing, tells the planner nothing', async () => {
	expect(
		await run_picked(scope, {
			generate: true,
			picks: null,
			project_id: null,
		}),
	).toBeUndefined();
	expect(
		await run_picked(scope, {
			generate: false,
			picks,
			project_id: 'p1',
		}),
	).toBeUndefined();
	expect(db_api.read_picks).not.toHaveBeenCalled();
});

test('picks are read again by ID, as the workspace has them now', async () => {
	vi.mocked(db_api.read_picks).mockResolvedValue({
		connections: [
			{
				id: 'c-search',
				name: 'Tavily',
				adapter: 'http',
				service: 'tavily',
			},
		],
		agents: [
			{ id: 'a1', name: 'New name', instructions: 'Checks links.' },
		],
		workflows: [],
		project: { id: 'p1', name: 'todo-app', file_count: 7 },
		starter: null,
	});

	const picked = await run_picked(scope, {
		generate: true,
		picks,
		project_id: 'p1',
	});

	expect(db_api.read_picks).toHaveBeenCalledWith(
		scope.db,
		'workspace',
		{
			connection_ids: ['c-search', 'c-gone'],
			agent_ids: ['a1'],
			workflow_ids: [],
			project_id: 'p1',
			starter_id: null,
		},
	);
	expect(picked).toEqual({
		connections: [{ id: 'c-search', name: 'Tavily', search: true }],
		agents: [{ name: 'New name', instructions: 'Checks links.' }],
		workflows: [],
		project: { name: 'todo-app', file_count: 7 },
		starter: null,
		kind: 'agent',
		schedule: null,
	});
	expect(db_api.get_factory_starter).not.toHaveBeenCalled();

	// And they are lines of the planner's instructions.
	const instructions = generate_instructions(
		'- Reason.',
		[],
		{
			time_zone: null,
			connections: [],
			images: [],
			readiness: () => [],
			picked,
		},
		{ extensions: [], tools: [] },
	);

	expect(instructions).toContain('What the person picked.');
	expect(instructions).toContain('- Make an agent. This is decided');
	expect(instructions).toContain(
		'- Prefer "Tavily" (c-search) for web search',
	);
	expect(instructions).toContain(
		'- Work in the existing project "todo-app" (7 files)',
	);
	// A picked agent is listed among the saved ones it can reuse.
	expect(instructions).toContain('- New name: Checks links.');
});

test('/now is the person saying start, until creation is told otherwise', () => {
	expect(started_now({ picks }, undefined)).toEqual({
		kind: 'agent',
		rounds: 0,
		decision: 'start',
	});
	// Creation stopped once for a fact only the person has: still start.
	expect(
		started_now({ picks }, { kind: 'workflow', rounds: 1 }),
	).toEqual({ kind: 'workflow', rounds: 1, decision: 'start' });

	const approved = {
		kind: null,
		rounds: 0,
		decision: 'approved',
	} as const;

	expect(started_now({ picks }, approved)).toBe(approved);
	expect(
		started_now({ picks: { ...picks, now: false } }, undefined),
	).toBeUndefined();
	expect(started_now({ picks: null }, undefined)).toBeUndefined();
});

test('a picked starter is read again, as who is on its team', async () => {
	vi.mocked(db_api.read_picks).mockResolvedValue({
		connections: [],
		agents: [],
		workflows: [],
		project: null,
		starter: null,
	});
	vi.mocked(db_api.get_factory_starter).mockResolvedValue({
		id: 's1',
		name: 'Briefings (renamed)',
		description: 'Weekly briefings.',
		updated_at: '2026-11-01T00:00:00Z',
		is_default: false,
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
		teams: [{ name: 'Team', purpose: '' }],
		members: [
			{
				role: 'lead',
				name: 'Editor',
				instructions: 'SECRET-INSTRUCTIONS',
				responsibilities: 'Plans.',
				model_id: 'model',
				allowed_tools: [],
			},
			{
				role: 'member',
				name: 'Writer',
				instructions: 'Write it.',
				responsibilities: 'Drafts.',
				model_id: 'model',
				allowed_tools: ['shell'],
			},
		],
	});

	const picked = await run_picked(scope, {
		generate: true,
		picks: {
			...picks,
			project: null,
			starter: { id: 's1', name: 'Briefings' },
			kind: 'factory',
		},
		project_id: null,
	});

	expect(db_api.get_factory_starter).toHaveBeenCalledWith(
		scope.db,
		'workspace',
		's1',
	);
	expect(picked?.starter).toEqual({
		name: 'Briefings (renamed)',
		teams: [{ name: 'Team', purpose: '' }],
		members: [
			{ role: 'lead', name: 'Editor', responsibilities: 'Plans.' },
			{ role: 'member', name: 'Writer', responsibilities: 'Drafts.' },
		],
	});

	// A starter deleted since is left out.
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(undefined);
	expect(
		(
			await run_picked(scope, {
				generate: true,
				picks: { ...picks, starter: { id: 's1', name: 'Briefings' } },
				project_id: null,
			})
		)?.starter,
	).toBeNull();
});
