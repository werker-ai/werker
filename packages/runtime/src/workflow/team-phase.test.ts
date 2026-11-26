import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { createRegistry, Harness } from '@earendil-works/pi-durable';
import { MemoryStorage } from '@earendil-works/pi-durable/storage/memory';
import {
	scripted_models,
	type ScriptedAnswer,
} from '@werkerai/connections';
import type {
	RunEventData,
	TeamDraft,
	TeamSetupContext,
} from '@werkerai/domain';
import { team_summary } from '@werkerai/rules';
import { expect, test, vi } from 'vitest';
import { answer_of } from '../run/events.ts';
import {
	workflow_extension,
	type WorkflowResult,
} from '../workflow.ts';
import type { TeamSetup } from './types.ts';

const context: TeamSetupContext = {
	factory_name: 'Briefings',
	brief: 'Research competitors and write a weekly briefing.',
	lead: {
		name: 'Factory lead',
		responsibilities: 'Coordinate.',
		instructions: 'Coordinate the work.',
		tools: [],
	},
	specialists: [
		{
			name: 'Unassigned specialist',
			responsibilities: 'Do the work.',
			instructions: 'Carry out the work.',
			tools: ['shell'],
		},
	],
	added_tools: ['shell'],
	min_specialists: 1,
	max_specialists: 4,
};

const member = (name: string, tools: string[] = []) => ({
	name,
	responsibilities: `${name} owns its part.`,
	instructions: `You are the ${name}.`,
	tools,
});

const good = {
	lead: member('Editor'),
	specialists: [member('Researcher', ['shell']), member('Writer')],
};

/** A factory in memory: its team is written once. */
function fake_team(written: TeamDraft | null = null) {
	let team = written;
	const images: TeamSetup['images'] = [];

	return {
		context: vi.fn<TeamSetup['context']>(async () => context),
		save: vi.fn<TeamSetup['save']>(async (saved) => {
			team ??= saved;
		}),
		saved: vi.fn<TeamSetup['saved']>(async () =>
			team ? team_summary(team) : null,
		),
		failed: vi.fn<TeamSetup['failed']>(),
		images,
	};
}

const unused = async (): Promise<never> => {
	throw new Error('a team setup does not use this');
};

/**
 * Runs the workflow task as a team setup on Pi Durable, with a model
 * that answers from `answers`, and gives how it ended.
 */
async function set_up(
	answers: readonly ScriptedAnswer[],
	team: ReturnType<typeof fake_team>,
) {
	const model = scripted_models(answers);

	const events: {
		kind: string;
		text: string;
		data?: RunEventData;
	}[] = [];

	// The harness and the workflow task need each other.
	let harness_ref: Harness | undefined;

	const workflow = workflow_extension({
		harness: () => harness_ref!,
		answer_of,
		log: (kind, text, data) =>
			events.push(data ? { kind, text, data } : { kind, text }),
		store: {
			save: unused,
			load: async () => null,
			plan: async () => null,
			agents: async () => [],
		},
		reports: { save: unused, load: async () => undefined },
		equipment: { load: async () => null },
		abilities: '',
		planning: {
			time_zone: null,
			connections: [],
			readiness: () => [],
			images: [],
		},
		inspection: { extensions: [], tools: [] },
		team,
	});

	const registry = createRegistry();

	registry.install(workflow.extension);
	registry.install(workflow.generate_extension);
	registry.install(workflow.step_extension);

	const harness = await Harness.open(
		new MemoryStorage(),
		{
			models: model.models,
			registry,
			settings: { extensions: [workflow.extension] },
		},
		BACKGROUND_CONTEXT,
	);

	harness_ref = harness;

	try {
		const root = await harness.root(BACKGROUND_CONTEXT, {
			agent: {
				model: { provider: model.provider, modelId: model.model_id },
			},
		});

		const task_id = await root.commit(
			(tx) =>
				tx.createTask(
					workflow.workflow_task,
					{ team: true, segment: 0 },
					{ ownership: { kind: 'conversation' } },
				),
			BACKGROUND_CONTEXT,
		);

		const settled = await harness.waitForTask(
			// SAFETY: the workflow task created just above; the commit
			// returns its ID without its result type.
			task_id as Parameters<
				typeof harness.waitForTask<WorkflowResult>
			>[0],
			BACKGROUND_CONTEXT,
		);

		return {
			outcome: settled.state.outcome,
			events,
			calls: model.calls(),
		};
	} finally {
		await harness.close(BACKGROUND_CONTEXT);
	}
}

test('the generator writes the team with define_team and the run ends with who is on it', async () => {
	const team = fake_team();

	const { outcome, events, calls } = await set_up(
		[
			{
				say: 'Planning a researcher and a writer.',
				call: { name: 'define_team', args: good },
			},
		],
		team,
	);

	expect(outcome).toEqual({
		status: 'completed',
		result: {
			outputs: [
				{ name: 'Team', summary: team_summary(good), files: [] },
			],
		},
	});
	expect(team.save).toHaveBeenCalledExactlyOnceWith(good);
	expect(team.failed).not.toHaveBeenCalled();
	// Saving ends the generator's run: the model is not called again.
	expect(calls).toBe(1);
	// The page that follows it is told it started and what was said.
	expect(events[0]).toEqual({
		kind: 'step',
		text: 'setting up the team',
		data: { type: 'generating' },
	});
	expect(
		events.some(
			(event) =>
				event.data?.type === 'creation' &&
				event.data.kind === 'saying' &&
				event.data.text === 'Planning a researcher and a writer.',
		),
	).toBe(true);
});

test('a team that grants a tool is refused, and the generator fixes it', async () => {
	const team = fake_team();

	const { outcome, calls } = await set_up(
		[
			{
				call: {
					name: 'define_team',
					args: { ...good, lead: member('Editor', ['shell']) },
				},
			},
			{ call: { name: 'define_team', args: good } },
		],
		team,
	);

	expect(outcome.status).toBe('completed');
	expect(calls).toBe(2);
	expect(team.save).toHaveBeenCalledExactlyOnceWith(good);
});

test('a generator that answers without writing a team fails the setup with its reason', async () => {
	const team = fake_team();

	const { outcome } = await set_up(
		[{ say: 'I cannot tell what this team should do.' }],
		team,
	);

	expect(outcome).toMatchObject({
		status: 'failed',
		error: {
			message:
				'The team was not set up: I cannot tell what this team should do.',
		},
	});
	expect(team.save).not.toHaveBeenCalled();
	expect(team.failed).toHaveBeenCalledExactlyOnceWith(
		'I cannot tell what this team should do.',
	);
});

test('a team that never fits the bounds is not written', async () => {
	const team = fake_team();

	const none = {
		call: { name: 'define_team', args: { ...good, specialists: [] } },
	};

	const { outcome } = await set_up(
		[none, { say: 'I could not write a team that fits.' }],
		team,
	);

	expect(outcome.status).toBe('failed');
	expect(team.save).not.toHaveBeenCalled();
});

test('a retried run whose team is already written calls no model', async () => {
	const team = fake_team(good);
	const { outcome, calls } = await set_up([], team);

	expect(outcome).toMatchObject({
		status: 'completed',
		result: { outputs: [{ summary: team_summary(good) }] },
	});
	expect(calls).toBe(0);
	expect(team.save).not.toHaveBeenCalled();
});
