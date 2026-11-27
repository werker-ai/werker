import type {
	CreationQuestion,
	RunStatus,
	Shaping,
} from '@werkerai/domain';

/** The stages of shaping, in order, as "Step n of 4" counts them. */
export const shaping_stages = [
	'understand',
	'questions',
	'brief',
	'start',
] as const;

export type ShapingStage = 1 | 2 | 3 | 4;

/**
 * Which stage shaping is at, from the run's status and where shaping
 * stands. Stages count stages, not questions: a second round of
 * questions is stage 2 again.
 */
export function shaping_stage(
	status: RunStatus,
	at: {
		/** Questions the run is waiting on. */
		questions: number;
		shaping: Shaping | null | undefined;
		/** The work is saved. */
		saved: boolean;
	},
): ShapingStage {
	const decision = at.shaping?.decision;

	if (at.saved || decision === 'approved' || decision === 'start')
		return 4;

	if (status === 'needs_input') {
		if (at.questions > 0) return 2;

		return at.shaping?.brief ? 3 : 1;
	}

	// Answered, or answers changed: the brief is being written.
	return decision ? 3 : 1;
}

/** The pick that means "something else", typed by the person. */
export const other_pick = 'other';

/** One question's answer as the card holds it. */
export type Choice = {
	/** The index of an offered answer, as text, or `other_pick`. */
	pick: string;
	/** What the person typed for "something else". */
	other: string;
};

/** The answers a question offers: the recommended one first. */
export function offered_answers(question: CreationQuestion) {
	return [
		...(question.recommended ? [question.recommended] : []),
		...(question.options ?? []),
	];
}

/**
 * How a question starts on the card: its recommended answer picked,
 * or free text when it offers none. `answer` is what the person
 * answered before, when they come back to change it.
 */
export function initial_choice(
	question: CreationQuestion,
	answer?: string,
): Choice {
	const offered = offered_answers(question);

	if (answer === undefined)
		return { pick: offered.length ? '0' : other_pick, other: '' };

	const at = offered.indexOf(answer);

	return at === -1
		? { pick: other_pick, other: answer }
		: { pick: String(at), other: '' };
}

/** The answer a choice stands for; empty when nothing was typed. */
export function chosen_answer(
	question: CreationQuestion,
	choice: Choice,
) {
	if (choice.pick === other_pick) return choice.other.trim();

	return offered_answers(question)[Number(choice.pick)] ?? '';
}
