import type { RunDetail } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { connect } from '../client.ts';
import { CliError, usage } from '../failure.ts';
import { whole_number } from '../input.ts';
import { guarded, print } from '../output.ts';
import { json_flag } from './shared.ts';

type Asked = {
	answers: string[];
	approve?: boolean | undefined;
	start?: boolean | undefined;
};

/** The operation that answers what a run is waiting for. */
export function answer_operation(
	run: Pick<RunDetail, 'questions' | 'shaping'>,
	{ answers, approve, start }: Asked,
) {
	if (
		[approve, start, answers.length > 0].filter(Boolean).length !== 1
	)
		throw usage('Give answers, --approve or --start.');

	if (approve) return { operation: 'runs.approve_brief', input: {} };

	if (start) return { operation: 'runs.start_creation', input: {} };

	if (run.questions?.length)
		return {
			operation: 'runs.answer_creation',
			input: { answers },
		};

	return {
		operation: 'runs.answer',
		input: { answer: answers.join(' ') },
	};
}

export const answer = defineCommand({
	meta: {
		name: 'answer',
		description:
			'Answer a run that is waiting. The key has to be one that may.',
	},
	args: {
		run: {
			type: 'positional',
			description: 'The run’s ID, then the answer to each question',
			required: true,
		},
		approve: {
			type: 'boolean',
			description: 'Approve the brief it stopped with',
		},
		start: {
			type: 'boolean',
			description: 'Accept every recommendation and start',
		},
		resumes: {
			type: 'string',
			description:
				'The run’s `resumes` when it was read, so a late answer is refused',
		},
		...json_flag,
	},
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();

			const run = await client.call<RunDetail>('runs.get', {
				run_id: args.run,
			});

			if (run.status !== 'needs_input')
				throw new CliError(
					`The run is ${run.status}, and not waiting for an answer.`,
				);

			const { operation, input } = answer_operation(run, {
				answers: args._.slice(1),
				approve: args.approve,
				start: args.start,
			});

			const result = await client.call<{ started?: boolean }>(
				operation,
				{
					run_id: run.id,
					resumes: args.resumes
						? whole_number(args.resumes, 'resumes')
						: (run.resumes ?? 0),
					...input,
				},
			);

			if (result.started === false)
				throw new CliError('The run was not waiting to start.');

			print(result, args.json, () => ['Answered.']);
		}),
});
