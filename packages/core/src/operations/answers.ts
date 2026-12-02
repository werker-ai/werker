import * as v from 'valibot';
import { run_action } from '../audit.ts';
import { answer_run } from '../runs/runs.ts';
import {
	answer_creation,
	approve_brief,
	start_creation,
} from '../shaping.ts';
import {
	define_operation,
	OperationError,
	type OperationContext,
} from './define.ts';
import { id_schema, name_schema, resumes_schema } from './schemas.ts';

const stale = () =>
	new OperationError(
		'conflict',
		'This question is no longer waiting for an answer. Refresh to see the latest question.',
	);

const answered = async (
	context: OperationContext,
	run_id: string,
	changed: boolean,
) => {
	if (!changed) throw stale();

	await context.audit(run_action('run.answered', run_id));

	return { run_id };
};

export const runs_answer = define_operation({
	name: 'runs.answer',
	kind: 'answer',
	summary:
		'Answers a run waiting for input; it continues from the step that asked. `resumes` is the run’s, so a late answer is refused.',
	permission: 'run:workflow',
	input: v.object({
		run_id: id_schema,
		answer: name_schema,
		resumes: resumes_schema,
	}),
	run: async (context, { run_id, answer, resumes }) =>
		answered(
			context,
			run_id,
			await answer_run(
				context.db,
				context.workspace_id,
				run_id,
				answer,
				resumes,
			),
		),
});

export const runs_answer_creation = define_operation({
	name: 'runs.answer_creation',
	kind: 'answer',
	summary:
		'Answers the questions asked while work is shaped, one per question in order; an empty answer takes the recommended one. `decision` "start" starts with no further stop.',
	permission: 'run:workflow',
	input: v.object({
		run_id: id_schema,
		answers: v.optional(v.array(v.pipe(v.string(), v.trim())), []),
		resumes: resumes_schema,
		decision: v.optional(v.picklist(['answered', 'start'])),
	}),
	run: async (context, { run_id, answers, resumes, decision }) =>
		answered(
			context,
			run_id,
			await answer_creation(
				context.db,
				context.workspace_id,
				run_id,
				answers,
				resumes,
				decision,
			),
		),
});

export const runs_approve_brief = define_operation({
	name: 'runs.approve_brief',
	kind: 'answer',
	summary:
		'Approves the brief a described run stopped with; the work is saved and starts.',
	permission: 'run:workflow',
	input: v.object({ run_id: id_schema, resumes: resumes_schema }),
	run: async (context, { run_id, resumes }) =>
		answered(
			context,
			run_id,
			await approve_brief(
				context.db,
				context.workspace_id,
				run_id,
				resumes,
			),
		),
});

export const runs_start_creation = define_operation({
	name: 'runs.start_creation',
	kind: 'answer',
	summary:
		'Starts work that is waiting while it is shaped: accepts every recommended answer, or approves the brief. `started` is false when it was waiting for neither.',
	permission: 'run:workflow',
	input: v.object({ run_id: id_schema, resumes: resumes_schema }),
	run: async (context, { run_id, resumes }) => {
		const started = await start_creation(
			context.db,
			context.workspace_id,
			run_id,
			resumes,
		);

		if (started)
			await context.audit(run_action('run.answered', run_id));

		return { started };
	},
});
