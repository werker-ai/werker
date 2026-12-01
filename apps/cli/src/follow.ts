import type {
	RunDetail,
	RunEvent,
	RunOutcome,
} from '@werkerai/domain';
import { setTimeout as wait } from 'node:timers/promises';
import type { Client } from './client.ts';
import { exit_codes, type ExitCode } from './failure.ts';
import { plain } from './output.ts';

const poll_ms = 2000;

type Events = { events: RunEvent[]; run: RunOutcome };

/** What a run's status means for the command that followed it. */
export function run_code(
	status: RunOutcome['status'],
): ExitCode | null {
	switch (status) {
		case 'done':
			return exit_codes.ok;
		case 'failed':
		case 'cancelled':
			return exit_codes.failed;
		case 'needs_input':
			return exit_codes.needs_answer;
		default:
			return null;
	}
}

/**
 * An event as a line of progress; null for what is Werker's own working,
 * such as what the planner was told, or is in the result anyway.
 */
export function progress_line({ kind, text, data }: RunEvent) {
	if (!data)
		return kind === 'status' || kind === 'project' ? text : null;

	switch (data.type) {
		case 'creation':
			// A line is sent again as it grows: only the finished one.
			return data.done && data.text ? data.text : null;
		case 'generated':
			return `Planned: ${data.steps.map(({ name }) => name).join(', ')}`;
		case 'factory':
			return `Made the factory ${data.name}`;
		case 'generating':
		case 'step':
			return text;
		default:
			return null;
	}
}

/**
 * Follows a run until it ends, stops for an answer or the time is up,
 * telling what it does on stderr so stdout stays the result.
 */
export async function follow_run(
	client: Client,
	run_id: string,
	options: {
		timeout_s: number;
		quiet?: boolean | undefined;
		poll_ms?: number;
	},
): Promise<{ run: RunDetail; code: ExitCode }> {
	const until = Date.now() + options.timeout_s * 1000;
	let after = 0;

	for (;;) {
		const { events, run } = await client.call<Events>('runs.events', {
			run_id,
			after,
		});

		after = events.at(-1)?.id ?? after;

		if (!options.quiet)
			for (const line of events.map(progress_line))
				if (line) console.error(plain(line));

		const code = run_code(run.status);
		const over = Date.now() >= until;

		if (code !== null || over)
			return {
				run: await client.call<RunDetail>('runs.get', { run_id }),
				code: code ?? exit_codes.still_going,
			};

		await wait(options.poll_ms ?? poll_ms);
	}
}

/** A run as lines: how it stands, its result, and what it asks. */
export function run_lines(run: RunDetail): string[] {
	const questions = run.questions ?? [];

	return [
		`${run.id}  ${run.status}`,
		...(run.result ? ['', run.result] : []),
		...(run.error ? ['', run.error] : []),
		...(run.status === 'needs_input'
			? ['', ...waiting_lines(run, questions)]
			: []),
	];
}

function waiting_lines(
	run: RunDetail,
	questions: NonNullable<RunDetail['questions']>,
) {
	if (questions.length)
		return [
			...questions.map(
				(question, index) =>
					`${index + 1}. ${question.question}${question.recommended ? ` (recommended: ${question.recommended})` : ''}`,
			),
			'',
			`Answer each in order: werker answer ${run.id} "…" "…"`,
		];

	const brief = run.shaping?.brief;

	if (brief && !run.setup?.length)
		return [
			`${brief.name}: ${brief.summary}`,
			...brief.parts.map((part) => `- ${part}`),
			'',
			`Approve it: werker answer ${run.id} --approve`,
		];

	return [
		run.needs ?? 'It is waiting for something.',
		'',
		run.setup?.length
			? 'Set that up in Werker, then answer there.'
			: `Answer: werker answer ${run.id} "…"`,
	];
}
