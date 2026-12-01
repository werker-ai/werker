import type { CreationOutcome } from '@werkerai/domain';

/**
 * Shaping on the creation page (/new/[id]): the questions, the brief
 * and where it is in the four stages.
 */
export const shaping_copy = {
	label: 'Shaping',
	/** What is being shaped; `unknown` until creation has said. */
	shaping: {
		agent: 'Shaping an agent',
		workflow: 'Shaping a workflow',
		factory: 'Shaping a factory',
		unknown: 'Shaping your work',
	},
	step: (stage: number, total: number) => `Step ${stage} of ${total}`,
	stages: {
		understand: 'Understand',
		questions: 'Questions',
		brief: 'Brief',
		start: 'Start',
	},
	questions_heading: 'A few questions',
	brief_heading: 'Check the brief',
	looking_up: (about: string) =>
		about ? `Looking up ${about}` : 'Looking something up',
	looked_up: (about: string) =>
		about ? `Looked up ${about}` : 'Looked something up',
	asked: 'Asked you a few questions',
	briefed: 'Wrote the brief',
	start_now: 'Just do it now',
	start_now_hint:
		'Accepts every recommended answer and starts the work.',
	start_queued: 'Starting as soon as it can',
	questions_title: 'Before this is built',
	questions_description:
		'Each question has a recommended answer already picked. Change any you like. Nothing is saved or run yet.',
	recommended: 'Recommended',
	other: 'Something else',
	other_label: (label: string) => `${label}: your answer`,
	other_placeholder: 'Type your answer',
	email_placeholder: 'name@example.com',
	continue: 'Continue',
	continuing: 'Continuing…',
	back_to_brief: 'Back to the brief',
	will_make: {
		agent: 'An agent',
		workflow: 'A workflow',
		factory: 'A factory',
	} satisfies Record<CreationOutcome, string>,
	parts: {
		agent: 'What it does',
		workflow: 'Steps',
		factory: 'Members and teams',
	} satisfies Record<CreationOutcome, string>,
	done: 'Done means',
	assumed: 'Assumed',
	nothing_assumed: 'Nothing was assumed.',
	brief_note:
		'Nothing is saved or run until you approve. You can still edit it afterwards.',
	approve: 'Approve and start',
	approving: 'Starting…',
	change_answers: 'Change answers',
	edit_request: 'Edit the request',
	start_failed: 'Could not start. Try again.',
} as const;
