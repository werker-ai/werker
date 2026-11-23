import type { CreationQuestion } from '@werkerai/domain';

/** The most details creation may ask for at once. */
export const most_questions = 5;

const label_length = 60;
const text_length = 500;

/**
 * What is wrong with the details creation wants to ask for, as
 * sentences the generator can act on; empty when they can be shown.
 */
export function question_problems(
	questions: readonly CreationQuestion[],
) {
	const problems: string[] = [];

	if (!questions.length)
		problems.push('Ask for at least one detail.');

	if (questions.length > most_questions)
		problems.push(
			`Ask for at most ${most_questions} details: only what the work cannot be done without.`,
		);

	const labels = new Set<string>();

	for (const [
		index,
		{ label, question, example },
	] of questions.entries()) {
		const at = `Detail ${index + 1}`;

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
	}

	return problems;
}

/** What creation asked, as the text a waiting run shows. */
export function questions_text(
	questions: readonly CreationQuestion[],
) {
	return questions
		.map(({ label, question }) => `${label}: ${question}`)
		.join('\n');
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
