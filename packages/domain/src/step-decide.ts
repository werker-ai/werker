/**
 * What a workflow does after a step that has a decide question: go on
 * to the next step, skip the next step, or stop the run as done.
 */
export const step_decide_actions = [
	'go_on',
	'skip_next',
	'stop',
] as const;

export type StepDecideAction = (typeof step_decide_actions)[number];

/**
 * A yes/no question asked of classify@1 about a done step's result,
 * written by the person in the builder, and what happens for each
 * answer. Code decides: a clear yes takes `on_yes`, a clear no
 * `on_no`, and anything else goes on (apps/site/src/content/docs/engineering/decision-models.md).
 */
export type StepDecide = {
	/** The question, about the step's result. */
	readonly question: string;
	/** When the answer is yes. */
	readonly if_true: string;
	/** When the answer is no. */
	readonly if_false: string;
	readonly on_yes: StepDecideAction;
	readonly on_no: StepDecideAction;
};
