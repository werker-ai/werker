import { arr, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import type { CreationBrief } from '@werkerai/domain';
import {
	brief_problems,
	picked_kind_problem,
	type PickedFacts,
} from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from '../../tools/define.ts';

const outcomes = ['agent', 'workflow', 'factory'] as const;

const tidy = (lines: readonly string[] | undefined) =>
	(lines ?? []).flatMap((line) => (line.trim() ? [line.trim()] : []));

/**
 * The generator's way to stop creation with a brief for the person
 * to approve: what will be made, what done means, and what was
 * assumed. `teams` is whether this run can make a factory; `picked`
 * is what the person picked, which decides what may be briefed.
 */
export function propose_brief_tool(
	teams: boolean,
	picked?: PickedFacts,
) {
	return define_tool({
		name: 'propose_brief',
		description:
			'Show the person the brief before anything is saved. kind is what will be made; name is its name; summary says what it does in a sentence or two; parts lists its steps (or a team\u2019s members) in plain words, one line each; done lists what "done" means as short lines that can be checked; assumed lists what you decided without asking. Creation stops until they approve it or change their answers.',
		parameters: obj({
			kind: oneOf(outcomes),
			name: str(),
			summary: str(),
			parts: arr(str()),
			done: arr(str()),
			assumed: opt(arr(str())),
		}),
		// The model's own tool, like define_workflow.
		callers: ['model'],
		// Showing the same brief again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (args.kind === 'factory' && !teams)
				throw new Error(
					'A team cannot be created here. Brief an agent or a workflow instead.',
				);

			const brief: CreationBrief = {
				kind: args.kind,
				name: args.name.trim(),
				summary: args.summary.trim(),
				parts: tidy(args.parts),
				done: tidy(args.done),
				assumed: tidy(args.assumed),
			};

			const refused = picked_kind_problem(picked, brief.kind);

			const problems = [
				...(refused ? [refused] : []),
				...brief_problems(brief),
			];

			if (problems.length) throw new Error(problems.join(' '));

			return {
				output: [
					{
						type: 'text',
						text: 'Shown. Creation waits for the person to approve the brief.',
					},
				],
				// Read back by the generate phase once this run has ended.
				details: {
					brief: {
						...brief,
						parts: [...brief.parts],
						done: [...brief.done],
						assumed: [...brief.assumed],
					},
				},
				control: { terminate: true },
			};
		},
	});
}

// What propose_brief keeps in its result, read back once the
// generator's run has ended.
const proposed_schema = v.object({
	role: v.literal('toolResult'),
	toolName: v.literal('propose_brief'),
	isError: v.literal(false),
	details: v.object({
		brief: v.object({
			kind: v.picklist(outcomes),
			name: v.string(),
			summary: v.string(),
			parts: v.array(v.string()),
			done: v.array(v.string()),
			assumed: v.array(v.string()),
		}),
	}),
});

/** The brief the generator last proposed, from its conversation's entries. */
export function proposed_brief(
	entries: readonly { readonly model?: readonly object[] }[],
): CreationBrief | undefined {
	const results = entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(proposed_schema, message);

			return parsed.success ? [parsed.output.details.brief] : [];
		}),
	);

	return results.at(-1);
}
