import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { createRegistry, Harness } from '@earendil-works/pi-durable';
import { MemoryStorage } from '@earendil-works/pi-durable/storage/memory';
import {
	scripted_models,
	type ScriptedAnswer,
} from '@werkerai/connections';
import type { StarterChangeSource } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import type { Factory, RunEventData } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { answer_of } from '../../run/events.ts';
import type { RunScope } from '../../run/scope.ts';
import { starter_change_store } from '../../run/factory/starter-change.ts';
import {
	workflow_extension,
	type WorkflowResult,
} from '../../workflow.ts';
import type { StarterChangeRun } from '../types.ts';

/**
 * A factory's team changed by asking, on Pi Durable with a scripted
 * model and the real change store over a mocked database: a person's
 * change is saved and waits, a new factory's fit is applied at once.
 */

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	load_starter_change: vi.fn(),
	save_starter_proposal: vi.fn(async () => true),
	apply_factory_change: vi.fn(async () => ({
		factory_id: 'factory-1',
		factory_name: 'Data desk',
	})),
	record_change_error: vi.fn(async () => {}),
	record_audit_event: vi.fn(async () => {}),
}));

const factory: Factory = {
	id: 'factory-1',
	name: 'Data desk',
	description: 'Answers questions about sales data.',
	brief: { done: ['Each answer gives the number.'], assumed: [] },
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [{ id: 'team-1', name: 'Team', purpose: '', position: 0 }],
	members: [
		{
			id: 'm1',
			agent_id: 'agent-lead',
			name: 'Factory lead',
			instructions: 'Coordinate the work.',
			role: 'lead',
			team_id: null,
			responsibilities: 'Coordinates.',
			model_id: 'openai/luna',
			allowed_tools: [],
		},
		{
			id: 'm2',
			agent_id: 'agent-member',
			name: 'Unassigned specialist',
			instructions: 'Carry out the work.',
			role: 'member',
			team_id: 'team-1',
			responsibilities: 'Does the work.',
			model_id: 'openai/luna',
			allowed_tools: ['shell'],
			sandbox_image: null,
		},
	],
};

const source = (auto_apply: boolean): StarterChangeSource => ({
	target: 'factory',
	change_id: 'change-1',
	starter_id: '',
	starter_name: factory.name,
	starter_description: factory.description,
	request: auto_apply
		? 'Fit this team to the brief.'
		: 'Rename the specialist to Analyst.',
	content: null,
	factory,
	auto_apply,
	offered_models: ['openai/luna'],
	offered_tools: ['shell'],
	proposed: false,
});

const images = [
	{ image: 'node:22', is_default: true, contents: 'node' },
	{
		image: 'python:3.13-slim',
		is_default: false,
		contents: 'python, pandas',
	},
];

// SAFETY: the store reads only these fields of the scope.
const scope = {
	db: {},
	workspace_id: 'workspace',
	run_id: 'run-12345678',
	run_attempts: 1,
} as RunScope;

const lead = {
	role: 'lead',
	name: 'Desk lead',
	instructions: 'You take questions and report the number.',
	responsibilities: 'Takes questions and reports answers.',
	model_id: 'openai/luna',
	allowed_tools: [],
};

const analyst = (sandbox_image: string | null) => ({
	role: 'member',
	team: 'Team',
	name: 'Sales analyst',
	instructions: 'You work out the number in Python.',
	responsibilities: 'Works out the numbers from the data.',
	model_id: 'openai/luna',
	allowed_tools: ['shell'],
	sandbox_image,
});

const fitted = (image: string | null) => ({
	members: [lead, analyst(image)],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	summary: 'Gave the team a lead and an analyst for sales data.',
});

beforeEach(() => {
	vi.clearAllMocks();
});

const unused = async (): Promise<never> => {
	throw new Error('a starter change does not use this');
};

/**
 * Runs the workflow task as a starter change on Pi Durable, with a
 * model that answers from `answers`, and gives how it ended.
 */
async function change(
	answers: readonly ScriptedAnswer[],
	starter: StarterChangeRun,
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

test('a new factory’s fit picks a listed image, is fixed when refused, and is applied at once', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(
		source(true),
	);

	const store = starter_change_store(scope, images);

	const { outcome, calls } = await change(
		[
			// Not a listed image: refused with the choices.
			{
				call: {
					name: 'propose_starter_change',
					args: fitted('ubuntu:24.04'),
				},
			},
			{
				say: 'Writing an analyst who works in Python.',
				call: {
					name: 'propose_starter_change',
					args: fitted('python:3.13-slim'),
				},
			},
		],
		store,
	);

	expect(outcome.status).toBe('completed');
	expect(calls).toBe(2);
	expect(db_api.save_starter_proposal).toHaveBeenCalledOnce();
	expect(db_api.apply_factory_change).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		'change-1',
		expect.objectContaining({
			removed: [],
			members: [
				expect.objectContaining({
					agent_id: 'agent-lead',
					name: 'Desk lead',
				}),
				expect.objectContaining({
					agent_id: 'agent-member',
					name: 'Sales analyst',
					sandbox_image: 'python:3.13-slim',
				}),
			],
		}),
		expect.objectContaining({ run_id: 'run-12345678' }),
	);
});

test('a person’s change to a factory is saved to wait for them, and the brief is read', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(
		source(false),
	);

	const store = starter_change_store(scope, images);
	const context = await store.context();

	expect(context.starter_description).toContain(
		'Each answer gives the number.',
	);
	expect(context.fitting).toBe(false);

	const { outcome } = await change(
		[
			{
				call: {
					name: 'propose_starter_change',
					args: fitted(null),
				},
			},
		],
		store,
	);

	expect(outcome.status).toBe('completed');
	expect(db_api.save_starter_proposal).toHaveBeenCalledOnce();
	expect(db_api.apply_factory_change).not.toHaveBeenCalled();
});
