import type { ConversationId } from '@earendil-works/pi-durable';
import { saved_offers_text } from '@werkerai/rules';
import { end_task, type TaskRun } from '../task.ts';
import type {
	WorkflowDependencies,
	WorkflowTaskInput,
} from '../types.ts';

type Offering = Pick<
	WorkflowDependencies,
	'saved_offers' | 'shaped' | 'starter'
>;

/**
 * The request to look for saved work for, or null when creation should
 * not: only while a person follows creation, before it has stopped
 * once or started its conversation, and never for a team change.
 */
export function offer_request(
	{ saved_offers, shaped, starter }: Offering,
	input: Pick<WorkflowTaskInput, 'description' | 'asked'>,
	conversation: ConversationId | undefined,
) {
	const description = input.description?.trim();

	if (
		!saved_offers ||
		starter ||
		!description ||
		conversation ||
		input.asked ||
		shaped?.mode !== 'shape' ||
		shaped.shaping
	)
		return null;

	return description;
}

/**
 * Before creation makes anything: when saved work already does what
 * was asked, the run waits for the person to run one or make something
 * new. False when nothing is offered, and creation goes on as before.
 */
export async function paused_for_offers(
	dependencies: Offering & Pick<WorkflowDependencies, 'log'>,
	run: TaskRun<'generate'>,
) {
	const { task } = run;

	const request = offer_request(
		dependencies,
		task.input,
		task.state.checkpoint.conversation,
	);

	const { saved_offers } = dependencies;

	if (!request || !saved_offers) return false;

	const offers = await saved_offers(request);

	if (!offers.length) return false;

	const needs = saved_offers_text(offers);

	dependencies.log('offers', needs);
	await end_task(run, {
		status: 'completed',
		result: { outputs: [], paused: { index: -1, needs, offers } },
	});

	return true;
}
