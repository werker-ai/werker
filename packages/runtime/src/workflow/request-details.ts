import { arr, obj, opt, str } from '@earendil-works/pi-schema';
import type { CreationQuestion } from '@werkerai/domain';
import { question_problems } from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from '../tool.ts';

/**
 * The generator's way to stop creation and ask the person. It keeps no
 * state, so every run shares it.
 */
export const request_details = define_tool({
	name: 'request_details',
	description:
		'Ask the person for what the work cannot be done without and only they can give. Nothing is saved; creation stops until they answer, then starts again with their answers. One entry per missing thing: a label of a few words, the question, and an example answer when it helps.',
	parameters: obj({
		details: arr(
			obj({
				label: str(),
				question: str(),
				example: opt(str()),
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
			details: { questions },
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
		questions: v.array(
			v.object({
				label: v.string(),
				question: v.string(),
				example: v.nullable(v.string()),
			}),
		),
	}),
});

/** The details the generator last asked for, from its conversation's entries. */
export function asked_details(
	entries: readonly { readonly model?: readonly object[] }[],
): CreationQuestion[] | undefined {
	const results = entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(asked_schema, message);

			return parsed.success ? [parsed.output.details.questions] : [];
		}),
	);

	return results.at(-1);
}
