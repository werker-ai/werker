import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { createRegistry, Harness } from '@earendil-works/pi-durable';
import { MemoryStorage } from '@earendil-works/pi-durable/storage/memory';
import {
	scripted_models,
	type ScriptedAnswer,
} from '@werkerai/connections';
import type {
	FactoryStarterMember,
	RunEventData,
	StarterProposal,
} from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { answer_of } from '../../run/events.ts';
import {
	workflow_extension,
	type WorkflowResult,
} from '../../workflow.ts';
import type {
	StarterChangeContext,
	StarterChangeRun,
} from '../types.ts';

const member = (
	role: FactoryStarterMember['role'],
	name: string,
): FactoryStarterMember => ({
	role,
	name,
	instructions: `You are the ${name}.`,
	responsibilities: `${name} owns its part.`,
	model_id: 'openai/luna',
	allowed_tools: [],
});

const context: StarterChangeContext = {
	target: 'starter',
	starter_name: 'Briefings',
	starter_description: 'Weekly competitor briefings.',
	request: 'Add a fact checker.',
	content: {
		teams: [{ name: 'Team', purpose: '' }],
		members: [member('lead', 'Editor'), member('member', 'Writer')],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	},
	offered_models: ['openai/luna'],
	offered_tools: [],
};

const good = {
	members: [
		...context.content.members,
		member('member', 'Fact checker'),
	],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	summary: 'Added a fact checker.',
};

/** A starter change in memory: its proposal is saved once. */
function fake_starter(written: StarterProposal | null = null) {
	let proposal = written;

	return {
		context: vi.fn<StarterChangeRun['context']>(async () => context),
		save: vi.fn<StarterChangeRun['save']>(async (saved) => {
			proposal ??= saved;
		}),
		saved: vi.fn<StarterChangeRun['saved']>(
			async () => proposal?.summary ?? null,
		),
		failed: vi.fn<StarterChangeRun['failed']>(),
	};
}

const unused = async (): Promise<never> => {
	throw new Error('a starter change does not use this');
};

/**
 * Runs the workflow task as a starter change on Pi Durable, with a
 * model that answers from `answers`, and gives how it ended.
 */
async function change(
	answers: readonly ScriptedAnswer[],
	starter: ReturnType<typeof fake_starter>,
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
		starter,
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
					{ starter: true, segment: 0 },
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

test('the generator proposes the change and the run ends with its summary', async () => {
	const starter = fake_starter();

	const { outcome, events, calls } = await change(
		[
			{
				say: 'Adding a fact checker.',
				call: { name: 'propose_starter_change', args: good },
			},
		],
		starter,
	);

	expect(outcome).toEqual({
		status: 'completed',
		result: {
			outputs: [
				{
					name: 'Starter change',
					summary: 'Added a fact checker.',
					files: [],
				},
			],
		},
	});
	expect(starter.save).toHaveBeenCalledExactlyOnceWith({
		content: {
			teams: [{ name: 'Team', purpose: '' }],
			members: good.members,
			conversation_prompt: null,
			turn_limit: null,
			listen: true,
		},
		summary: 'Added a fact checker.',
	});
	expect(starter.failed).not.toHaveBeenCalled();
	// Saving ends the generator's run: the model is not called again.
	expect(calls).toBe(1);
	expect(events[0]).toEqual({
		kind: 'step',
		text: 'changing the starter',
		data: { type: 'generating' },
	});
	// The page that follows it is told what was said.
	expect(
		events.some(
			(event) =>
				event.data?.type === 'creation' &&
				event.data.kind === 'saying' &&
				event.data.text === 'Adding a fact checker.',
		),
	).toBe(true);
});

test('a proposal that is refused is fixed by the generator', async () => {
	const starter = fake_starter();

	const two_leads = {
		...good,
		members: [...good.members, member('lead', 'Second lead')],
	};

	const { outcome, calls } = await change(
		[
			{ call: { name: 'propose_starter_change', args: two_leads } },
			{ call: { name: 'propose_starter_change', args: good } },
		],
		starter,
	);

	expect(outcome.status).toBe('completed');
	expect(calls).toBe(2);
	expect(starter.save).toHaveBeenCalledOnce();
});

test('a generator that answers without proposing fails the run with its reason', async () => {
	const starter = fake_starter();

	const { outcome } = await change(
		[{ say: 'A starter cannot run on a schedule.' }],
		starter,
	);

	expect(outcome).toMatchObject({
		status: 'failed',
		error: {
			message:
				'No change to the starter was proposed: A starter cannot run on a schedule.',
		},
	});
	expect(starter.save).not.toHaveBeenCalled();
	expect(starter.failed).toHaveBeenCalledExactlyOnceWith(
		'A starter cannot run on a schedule.',
	);
});

test('a retried run whose proposal is already saved calls no model', async () => {
	const starter = fake_starter({
		content: context.content,
		summary: 'Saved before.',
	});

	const { outcome, calls } = await change([], starter);

	expect(outcome).toMatchObject({
		status: 'completed',
		result: { outputs: [{ summary: 'Saved before.' }] },
	});
	expect(calls).toBe(0);
	expect(starter.save).not.toHaveBeenCalled();
});
