import { parse_chart_spec } from '#lib/charts/spec.js';
import {
	all_nodes,
	code_fence,
	directive,
	node_kind,
	parse_markdown,
	shown_file_path,
} from '#lib/markdown/markdown.js';
import { markdown_copy } from '#lib/messaging.js';
import * as v from 'valibot';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { leaf_directives } from './markdown-directives.js';
import Markdown from './markdown.svelte';

// Rendering eval: what real agents wrote, as `pnpm eval:generation`
// saved it, rendered the way a run's page renders it. It checks that
// the components a result asks for can be placed: every directive is a
// registered one, every file shown is one the run kept, and every
// chart can be drawn. Run with `pnpm eval:rendering`.
const report_schema = v.object({
	model: v.string(),
	outcomes: v.array(
		v.object({
			name: v.string(),
			run_id: v.nullable(v.string()),
			status: v.optional(v.string()),
			result: v.optional(v.string()),
			// Reports from before this eval existed have no file list.
			run_files: v.optional(
				v.array(
					v.object({
						id: v.string(),
						position: v.number(),
						resume: v.number(),
						path: v.string(),
						name: v.string(),
						media_type: v.string(),
						size: v.number(),
					}),
				),
				[],
			),
		}),
	),
});

const reports = import.meta.glob(
	'../../../../../../data/evals/generation-*.json',
	{ eager: true, import: 'default' },
);

// Report names carry their time, so the last by name is the newest.
const newest = Object.keys(reports).sort().at(-1);

const report = newest
	? v.parse(report_schema, reports[newest])
	: undefined;

const cases = (report?.outcomes ?? []).flatMap((outcome) =>
	outcome.status === 'done' && outcome.run_id && outcome.result
		? [
				{
					name: outcome.name,
					run_id: outcome.run_id,
					result: outcome.result,
					files: outcome.run_files,
				},
			]
		: [],
);

const directive_kinds = new Set([
	'directive_inline',
	'directive_leaf',
	'directive_container',
]);

/** What a result asks the page to place, read from its markdown. */
function asked_for(result: string) {
	const doc = parse_markdown(result);
	const nodes = all_nodes(doc);

	return {
		directives: nodes.flatMap((node) => {
			if (!directive_kinds.has(node_kind(doc, node))) return [];
			const found = directive(doc, node);

			return found
				? [{ name: found.name, kind: node_kind(doc, node) }]
				: [];
		}),
		files: nodes
			.map((node) => shown_file_path(doc, node))
			.filter(Boolean),
		charts: nodes.flatMap((node) => {
			if (node_kind(doc, node) !== 'code_fence') return [];
			const fence = code_fence(doc, node);

			return fence.language === 'chart' ? [fence.text] : [];
		}),
	};
}

test('a generation report with finished runs is saved', () => {
	expect(
		cases.length,
		'Run `pnpm eval:generation` first: no finished run in data/evals/.',
	).toBeGreaterThan(0);
});

test.for(cases)(
	'$name: every component the result asks for is placed',
	async ({ run_id, result, files }) => {
		const asked = asked_for(result);
		await render(Markdown, { text: result, files, run_id });

		// A directive with no component shows as its source text.
		expect(
			asked.directives.filter(
				(found) =>
					found.kind !== 'directive_leaf' ||
					!leaf_directives.has(found.name),
			),
		).toEqual([]);

		for (const path of asked.files) {
			await expect
				.element(page.getByText(markdown_copy.missing_file(path)))
				.not.toBeInTheDocument();
		}

		for (const chart of asked.charts)
			expect(parse_chart_spec(chart)).toHaveProperty('spec');
	},
);

test('a run that kept files shows at least one with a ::file directive', () => {
	const kept = cases.filter((entry) => entry.files.length > 0);

	const showing = kept.filter((entry) =>
		asked_for(entry.result).directives.some(
			(found) => found.name === 'file',
		),
	);

	expect(
		kept.length,
		'No run in the report kept a file.',
	).toBeGreaterThan(0);
	expect(showing.map((entry) => entry.name)).not.toEqual([]);
});
