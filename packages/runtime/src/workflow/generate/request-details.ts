import { arr, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import {
	answer_formats,
	type CreationOutcome,
	type CreationQuestion,
} from '@werkerai/domain';
import { question_problems } from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from '../../tools/define.ts';

const outcomes = ['agent', 'workflow', 'factory'] as const;

/**
 * The generator's way to stop creation and ask the person: one card
 * of questions, each with the answer it recommends. It keeps no
 * state, so every run shares it.
 */
export const request_details = define_tool({
	name: 'request_details',
	description:
		'Ask the person one round of questions, shown as one card. Nothing is saved; creation stops until they answer, then starts again with their answers. kind is what you expect to make. One entry per question: a label of a few words, the question, recommended (the answer you would choose; it is selected for them), options (other answers worth offering), an example for a free-text answer when it helps, and format: email when the answer must be an email address.',
	parameters: obj({
		kind: opt(oneOf(outcomes)),
		details: arr(
			obj({
				label: str(),
				question: str(),
				recommended: opt(str()),
				options: opt(arr(str())),
				example: opt(str()),
				format: opt(oneOf(answer_formats)),
			}),
		),
	}),
	// The model's own tool, like define_workflow.
	callers: ['model'],
	// Asking again for the same details changes nothing.
	replay: 'safe',
	execute: async (args) => {
		const questions = args.details.map((detail) => ({
			label: detail.label.trim(),
			question: detail.question.trim(),
			example: detail.example?.trim() || null,
			recommended: detail.recommended?.trim() || null,
			options: (detail.options ?? []).flatMap((option) =>
				option.trim() ? [option.trim()] : [],
			),
			...(detail.format === 'email' && { format: detail.format }),
		}));

		const problems = question_problems(questions);

		if (problems.length) throw new Error(problems.join(' '));

		return {
			output: [
				{
					type: 'text',
					text: 'Asked. Creation waits for the answers.',
				},
			],
			// Read back by the generate phase once this run has ended.
			details: { questions, kind: args.kind ?? null },
			control: { terminate: true },
		};
	},
});

// What request_details keeps in its result, read back once the
// generator's run has ended.
const asked_schema = v.object({
	role: v.literal('toolResult'),
	toolName: v.literal('request_details'),
	isError: v.literal(false),
	details: v.object({
		kind: v.optional(v.nullable(v.picklist(outcomes))),
		questions: v.array(
			v.object({
				label: v.string(),
				question: v.string(),
				example: v.nullable(v.string()),
				recommended: v.optional(v.nullable(v.string())),
				options: v.optional(v.array(v.string())),
				format: v.optional(v.picklist(answer_formats)),
			}),
		),
	}),
});

/** What the generator last asked, with what it said it is shaping. */
export type Asked = {
	questions: CreationQuestion[];
	kind: CreationOutcome | null;
};

/** The questions the generator last asked, from its conversation's entries. */
export function asked_details(
	entries: readonly { readonly model?: readonly object[] }[],
): Asked | undefined {
	const results = entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(asked_schema, message);

			return parsed.success ? [parsed.output.details] : [];
		}),
	);

	const last = results.at(-1);

	return last
		? { questions: last.questions, kind: last.kind ?? null }
		: undefined;
}
