import { defineExtension } from '@earendil-works/pi-durable';
import { arr, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import type { StepStatus } from '@werkerai/domain';
import { step_account } from '@werkerai/rules';
import { define_tool } from '../tool.ts';
import type { StepReport, WorkflowDependencies } from './types.ts';

/** The step a conversation is running, as its tools need to know it. */
export type CurrentStep = {
	position: number;
	name: string;
	agent_id?: string;
};

/**
 * A step's report from what it gave finish_step, trimmed. Throws a
 * message the model can act on when the report is incomplete.
 */
export function step_report(args: {
	status: StepStatus;
	summary: string;
	files?: readonly string[] | undefined;
	reason?: string | undefined;
	procedure?: string | undefined;
	checked?: readonly string[] | undefined;
	assumed?: readonly string[] | undefined;
	worked_around?: readonly string[] | undefined;
}): StepReport {
	const report: StepReport = {
		status: args.status,
		summary: args.summary.trim(),
		files: [
			...new Set(
				(args.files ?? []).map((file) => file.trim()).filter(Boolean),
			),
		],
		reason: args.reason?.trim() || null,
		procedure:
			(args.status === 'done' && args.procedure?.trim()) || null,
		account: args.status === 'done' ? step_account(args) : null,
	};

	if (report.status === 'done' && !report.summary) {
		throw new Error('A done step needs a summary.');
	}

	if (report.status !== 'done' && !report.reason) {
		throw new Error(
			report.status === 'needs_input'
				? 'Say what you need in reason, as a question.'
				: 'Say why the step failed in reason.',
		);
	}

	return report;
}

const ask_text = (message: string) => {
	const trimmed = message.trim();

	if (!trimmed || trimmed.length > 20000)
		throw new Error('Give the members a concise message.');

	return trimmed;
};

const asked = {
	output: [
		{
			type: 'text' as const,
			text: 'Recorded. Finish this step now; the members are asked when it finishes, and you get another turn when they have all replied.',
		},
	],
};

/**
 * The tools a step's conversation has: finish_step and, in a factory
 * room, the two that ask other members. They act for the step running
 * now, which the step phase names with `set_current`.
 */
export function step_tools({
	reports,
	room,
}: Pick<WorkflowDependencies, 'reports' | 'room'>) {
	// The step running now. Steps run one at a time, and a restarted
	// phase sets it again before its model call is replayed.
	let current: CurrentStep | null = null;

	const finish_step = define_tool({
		name: 'finish_step',
		description:
			'End this step and report how it went: done with a markdown summary, any files under /work to keep, and what you checked, assumed and worked around; needs_input with the question only the person who asked can answer; or failed with why.',
		parameters: obj({
			status: oneOf(['done', 'needs_input', 'failed']),
			summary: str(),
			files: opt(arr(str())),
			reason: opt(str()),
			procedure: opt(str()),
			checked: opt(arr(str())),
			assumed: opt(arr(str())),
			worked_around: opt(arr(str())),
		}),
		// Saving the same report again replaces it, files included.
		replay: 'safe',
		execute: async (args) => {
			if (!current) throw new Error('No step is running.');

			const report = step_report(args);

			await reports.save(
				current.position,
				current.name,
				report,
				current.agent_id,
			);

			return {
				output: [
					{ type: 'text', text: `Reported ${report.status}.` },
				],
				control: { terminate: true },
			};
		},
	});

	const ask_members = define_tool({
		name: 'ask_members',
		description:
			'Post one message in this room addressed to members you can ask (listed in your instructions), by agent_id. Each of them replies in the room. You may ask once per turn; finish this step after asking.',
		parameters: obj({ agent_ids: arr(str()), message: str() }),
		replay: 'safe',
		execute: async ({ agent_ids, message }) => {
			if (!room || !current) throw new Error('No room to ask in.');
			await room.ask(agent_ids, ask_text(message));

			return asked;
		},
	});

	const open_room = define_tool({
		name: 'open_room',
		description:
			'Open a new room with members you can ask, by agent_id, and post one message to them there, instead of asking in this room. Use it for work that only concerns them. You may ask once per turn; finish this step after asking.',
		parameters: obj({
			subject: str(),
			agent_ids: arr(str()),
			message: str(),
		}),
		replay: 'safe',
		execute: async ({ subject, agent_ids, message }) => {
			if (!room || !current) throw new Error('No room to ask in.');
			const name = subject.trim().slice(0, 200);

			if (!name) throw new Error('Give the new room a subject.');
			await room.ask(agent_ids, ask_text(message), name);

			return asked;
		},
	});

	return {
		finish_step,
		step_extension: defineExtension({
			name: 'werker-step',
			tools: room
				? [finish_step, ask_members, open_room]
				: [finish_step],
		}),
		/** Names the step the tools act for from now on. */
		set_current: (step: CurrentStep) => {
			current = step;
		},
	};
}

export type StepTools = ReturnType<typeof step_tools>;
