import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import { createRegistry, Harness } from '@earendil-works/pi-durable';
import { MemoryStorage } from '@earendil-works/pi-durable/storage/memory';
import {
	scripted_models,
	type ScriptedAnswer,
} from '@werkerai/connections';
import { expect, test } from 'vitest';
import { answer_of } from '../../run/events.ts';
import { workflow_extension } from '../../workflow.ts';
import type { StepReport } from '../types.ts';

/** Exercise the real step conversation, including Pi's last tool round. */
async function run(answers: readonly ScriptedAnswer[]) {
	const model = scripted_models(answers);
	let harness: Harness;
	const reports = new Map<number, StepReport>();

	const workflow = workflow_extension({
		harness: () => harness,
		answer_of,
		log: () => {},
		store: {
			save: async () => {
				throw new Error('not generating');
			},
			load: async () => null,
			plan: async () => null,
			agents: async () => [],
		},
		reports: {
			save: async (position, _name, report) => {
				reports.set(position, report);
			},
			load: async (position) => reports.get(position),
		},
		equipment: { load: async () => null },
		abilities: '',
		planning: {
			time_zone: null,
			connections: [],
			readiness: () => [],
			images: [],
		},
		inspection: { extensions: [], tools: [] },
	});

	const registry = createRegistry();
	registry.install(workflow.extension);
	registry.install(workflow.step_extension);
	harness = await Harness.open(
		new MemoryStorage(),
		{
			models: model.models,
			registry,
			settings: { extensions: [workflow.extension] },
		},
		context,
	);

	try {
		const root = await harness.root(context, {
			agent: {
				model: { provider: model.provider, modelId: model.model_id },
			},
		});

		const id = await root.commit(
			(tx) =>
				tx.createTask(
					workflow.workflow_task,
					{
						steps: [
							{ name: 'Collect', instructions: 'Collect the input.' },
							{
								name: 'Summarise',
								instructions: 'Summarise the input.',
							},
						],
						segment: 0,
					},
					{ ownership: { kind: 'conversation' } },
				),
			context,
		);

		const settled = await harness.waitForTask(id, context);

		return { outcome: settled.state.outcome, calls: model.calls() };
	} finally {
		await harness.close(context);
	}
}

const repeat = {
	call: {
		name: 'finish_step',
		args: { status: 'done', summary: '' },
	},
};

const finish = {
	call: {
		name: 'finish_step',
		args: { status: 'done', summary: 'Reported.' },
	},
};

test('a step that keeps retrying stops at its cap and preserves earlier output', async () => {
	const result = await run([
		finish,
		...Array.from({ length: 25 }, () => repeat),
	]);

	expect(result.calls).toBe(25);
	expect(result.outcome).toMatchObject({
		status: 'failed',
		error: { message: expect.stringContaining('24 tool rounds') },
		result: { outputs: [{ name: 'Collect', summary: 'Reported.' }] },
	});
});

test('finishing on the last tool round counts as success, and the next step gets its own turns', async () => {
	const result = await run([
		...Array.from({ length: 23 }, () => repeat),
		finish,
		finish,
	]);

	expect(result.calls).toBe(25);
	expect(result.outcome).toMatchObject({
		status: 'completed',
		result: { outputs: [{ name: 'Collect' }, { name: 'Summarise' }] },
	});
});
