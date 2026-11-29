import type { WorkBrief } from './agents.ts';

/**
 * What a free-text answer has to be: any text, or an email address.
 * Absent means text.
 */
export const answer_formats = ['text', 'email'] as const;

export type AnswerFormat = (typeof answer_formats)[number];

/**
 * A question creation asks the person while it shapes the work: a
 * preference, a direction, or something only they can give. Shown as
 * one field of the question card.
 */
export type CreationQuestion = {
	/** A few words naming the thing asked about, for the field's label. */
	readonly label: string;
	/** What is asked, as one question. */
	readonly question: string;
	/** An example of a good answer, for the free-text placeholder. */
	readonly example: string | null;
	/**
	 * The answer creation recommends, selected until the person picks
	 * another. Null or absent when only the person can say.
	 */
	readonly recommended?: string | null;
	/** Other answers worth offering beside the recommended one. */
	readonly options?: readonly string[];
	/** What a typed answer has to be; absent means any text. */
	readonly format?: AnswerFormat;
};

/** What creation makes from a description. */
export type CreationOutcome = 'agent' | 'workflow' | 'factory';

/**
 * The brief the person approves before the work starts: what will be
 * made, what done means, and what was assumed.
 */
export type CreationBrief = WorkBrief & {
	readonly kind: CreationOutcome;
	readonly name: string;
	/** What will be made, in a sentence or two. */
	readonly summary: string;
	/** Its steps, or a team's members, each in plain words. */
	readonly parts: readonly string[];
};

/** How the person continued a creation that stopped while shaping. */
export type ShapingDecision =
	/** Answered the questions. */
	| 'answered'
	/** Went back from the brief and changed their answers. */
	| 'changed'
	/** Approved the brief. */
	| 'approved'
	/** Just do it now: every recommendation accepted, no more stops. */
	| 'start';

/**
 * Where shaping stands for a described run (`runs.pause.shaping`),
 * kept from one stop to the next.
 */
export type Shaping = {
	/** What is being shaped, once creation has said. */
	readonly kind: CreationOutcome | null;
	/** Rounds of questions asked so far. */
	readonly rounds: number;
	/**
	 * The last questions with the answers given, so the answers can be
	 * changed from the brief.
	 */
	readonly answered?: {
		readonly questions: readonly CreationQuestion[];
		readonly answers: readonly string[];
	};
	/** The brief shown for approval, and kept once approved. */
	readonly brief?: CreationBrief;
	/** Set when the person continues. */
	readonly decision?: ShapingDecision;
};
