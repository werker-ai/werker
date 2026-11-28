import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { expect, test, vi } from 'vitest';
import { define_factory_tool } from './define-factory.ts';
import { generate_instructions } from './generate-brief.ts';
import type { FactoryCreation, Shaped } from './types.ts';

type Execute = ReturnType<typeof define_factory_tool>['execute'];

// SAFETY: define_factory does not read the harness API.
const api = {} as Parameters<Execute>[1];

const factories = () => {
	const create = vi.fn<FactoryCreation['create']>(async () => {});

	const store: FactoryCreation = {
		create,
		created: async () => null,
	};

	return { store, create };
};

test('define_factory creates the team, trimmed, and ends creation', async () => {
	const { store, create } = factories();

	const result = await define_factory_tool({
		factories: store,
	}).execute(
		{
			name: ' Briefings ',
			description: ' Research competitors. ',
			done: [' A briefing names three competitors. '],
			assumed: ['English only.'],
		},
		api,
		BACKGROUND_CONTEXT,
	);

	expect(create).toHaveBeenCalledWith({
		name: 'Briefings',
		description: 'Research competitors.',
		brief: {
			done: ['A briefing names three competitors.'],
			assumed: ['English only.'],
		},
	});
	expect(result.control).toEqual({ terminate: true });
});

test('define_factory refuses a team without a name or a description, and a run that cannot make one', async () => {
	const { store, create } = factories();

	await expect(
		define_factory_tool({ factories: store }).execute(
			{ name: 'Briefings', description: '  ' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('needs a name and a description');
	expect(create).not.toHaveBeenCalled();
	await expect(
		define_factory_tool({ factories: store }).execute(
			{ name: 'Briefings', description: 'x'.repeat(4001) },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('description to 4000');
	expect(create).not.toHaveBeenCalled();
	await expect(
		define_factory_tool({}).execute(
			{ name: 'Briefings', description: 'Research.' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('cannot be created here');
});

test('a team keeps what done means from the brief the person approved', async () => {
	const { store, create } = factories();

	await define_factory_tool({
		factories: store,
		shaped: {
			mode: 'start',
			shaping: {
				kind: 'factory',
				rounds: 1,
				decision: 'approved',
				brief: {
					kind: 'factory',
					name: 'Briefings',
					summary: 'A team that writes briefings.',
					parts: ['Lead', 'Researcher'],
					done: ['Each briefing cites its sources.'],
					assumed: [],
				},
			},
		},
	}).execute(
		{ name: 'Briefings', description: 'Research competitors.' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(create).toHaveBeenCalledWith({
		name: 'Briefings',
		description: 'Research competitors.',
		brief: {
			done: ['Each briefing cites its sources.'],
			assumed: [],
		},
	});
});

test('a team without what done means is refused', async () => {
	const { store, create } = factories();

	await expect(
		define_factory_tool({ factories: store }).execute(
			{ name: 'Briefings', description: 'Research.' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('Say what done means');
	expect(create).not.toHaveBeenCalled();
});

const brief = (teams: boolean, shaped: Shaped = { mode: 'start' }) =>
	generate_instructions(
		'- shell',
		[],
		{
			time_zone: null,
			connections: [],
			readiness: () => [],
			images: [],
		},
		{ extensions: [], tools: [] },
		{ teams, shaped, sources: [] },
	);

test('the brief offers a team only where the run can make one', () => {
	expect(brief(true)).toContain('define_factory');
	expect(brief(false)).not.toContain('define_factory');
});

test('a team is shaped like anything else: no rule to create it without asking', () => {
	const shaping = brief(true, { mode: 'shape' });

	expect(shaping).toContain('a workflow or a team (kind "factory")');
	expect(shaping).toContain('request_details');
	expect(shaping).toContain('propose_brief');
	// Nothing is saved while the work is shaped.
	expect(shaping).not.toContain('define_factory');
	expect(brief(true)).not.toContain(
		'do not call define_workflow or request_details',
	);
});

test('define_factory refuses a team when the person picked something else, or something a team cannot take', async () => {
	const { store, create } = factories();

	const picked = {
		connections: [],
		agents: [],
		workflows: [],
		project: null,
		starter: null,
		kind: null,
		schedule: null,
	};

	const team = {
		name: 'Briefings',
		description: 'Research.',
		done: ['x'],
	};

	await expect(
		define_factory_tool({
			factories: store,
			planning: {
				time_zone: null,
				connections: [],
				images: [],
				readiness: () => [],
				picked: { ...picked, kind: 'workflow' },
			},
		}).execute(team, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('a workflow, not a team');
	await expect(
		define_factory_tool({
			factories: store,
			planning: {
				time_zone: null,
				connections: [],
				images: [],
				readiness: () => [],
				picked: {
					...picked,
					project: { name: 'todo', file_count: 3 },
				},
			},
		}).execute(team, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('which a team cannot take');
	expect(create).not.toHaveBeenCalled();
});
