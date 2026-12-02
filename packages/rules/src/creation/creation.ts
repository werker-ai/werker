import type { CreationQuestion } from '@werkerai/domain';

/** The most questions creation may ask in one round. */
export const most_questions = 4;

/** The most answers a question may offer beside the recommended one. */
export const most_options = 4;

const label_length = 60;
const text_length = 500;
const answer_length = 300;

/** The most characters a typed answer may have. */
export const typed_answer_length = 2000;

/** The most characters an email address may have. */
export const email_address_length = 320;

/**
 * Whether text is one email address: something, an @, then a domain.
 * Loose on purpose; the mail server has the last word.
 */
export function is_email_address(text: string) {
	return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text.trim());
}

/**
 * What is wrong with an answer the person typed for a question, as a
 * sentence to show them; null when it can be given. An empty answer
 * is not checked here: it takes the recommended one.
 */
export function typed_answer_problem(
	question: CreationQuestion,
	answer: string,
) {
	const typed = answer.trim();

	if (!typed) return null;

	if (typed.length > typed_answer_length)
		return `Keep the answer to ${typed_answer_length} characters.`;

	if (question.format === 'email' && !is_email_address(typed))
		return 'Enter an email address, like name@example.com.';

	return null;
}

/** What stands for an answer when a question recommends none. */
export const no_preference =
	'No preference: choose a sensible default.';

/** What is wrong with the answers one question offers. */
function offered_problems(
	at: string,
	{ recommended, options = [], format }: CreationQuestion,
) {
	const problems: string[] = [];
	const offered = [...(recommended ? [recommended] : []), ...options];

	if (options.length > most_options)
		problems.push(
			`${at}: offer at most ${most_options} other answers.`,
		);

	if (options.length && !recommended)
		problems.push(
			`${at}: say which answer you recommend in recommended.`,
		);

	if (offered.some((answer) => !answer.trim()))
		problems.push(`${at}: an offered answer is empty.`);

	if (
		format === 'email' &&
		offered.some((answer) => !is_email_address(answer))
	)
		problems.push(
			`${at} asks for an email address, so offer only email addresses.`,
		);

	if (offered.some((answer) => answer.length > answer_length))
		problems.push(
			`${at}: keep each offered answer under ${answer_length} characters.`,
		);

	if (
		new Set(offered.map((answer) => answer.toLowerCase())).size !==
		offered.length
	)
		problems.push(`${at} offers the same answer twice.`);

	return problems;
}

/**
 * What is wrong with the details creation wants to ask for, as
 * sentences the generator can act on; empty when they can be shown.
 */
export function question_problems(
	questions: readonly CreationQuestion[],
) {
	const problems: string[] = [];

	if (!questions.length) problems.push('Ask at least one question.');

	if (questions.length > most_questions)
		problems.push(
			`Ask at most ${most_questions} questions: only what changes the work and only the person can say.`,
		);

	const labels = new Set<string>();

	for (const [index, asked] of questions.entries()) {
		const { label, question, example } = asked;
		const at = `Question ${index + 1}`;

		if (!label) problems.push(`${at} needs a label.`);

		if (label.length > label_length)
			problems.push(
				`${at}: keep the label to a few words (${label_length} characters).`,
			);

		if (!question) problems.push(`${at} needs a question.`);

		if (
			question.length > text_length ||
			(example?.length ?? 0) > text_length
		)
			problems.push(
				`${at}: keep the question and the example under ${text_length} characters each.`,
			);

		if (labels.has(label.toLowerCase()))
			problems.push(`${at} repeats the label "${label}".`);
		labels.add(label.toLowerCase());
		problems.push(...offered_problems(at, asked));
	}

	return problems;
}

/** What creation asked, as the text a waiting run shows. */
export function questions_text(
	questions: readonly CreationQuestion[],
) {
	return questions
		.map(({ label, question, recommended }) =>
			recommended
				? `${label}: ${question} (recommended: ${recommended})`
				: `${label}: ${question}`,
		)
		.join('\n');
}

/**
 * The answer each question recommends, in order: what "just do it
 * now" accepts. A question that recommends none leaves the choice to
 * creation.
 */
export function recommended_answers(
	questions: readonly CreationQuestion[],
) {
	return questions.map(
		(question) => question.recommended?.trim() || no_preference,
	);
}

/**
 * The person's answers as one text, each under its question's label,
 * the form a waiting run's answer is kept in. Throws a TypeError when
 * an answer is missing.
 */
export function answers_text(
	questions: readonly CreationQuestion[],
	answers: readonly string[],
) {
	if (answers.length !== questions.length)
		throw new TypeError('Answer every question.');

	return questions
		.map(({ label }, index) => {
			const answer = answers[index]?.trim();

			if (!answer)
				throw new TypeError(`${label}: an answer is required.`);

			return `${label}: ${answer}`;
		})
		.join('\n');
}
