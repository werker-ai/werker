import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { line_of, script_regions } from './source.ts';

export const nested_ternary_message =
	'A ternary is one either/or. For more branches use if/return in a function or $derived.by, {#if} blocks in markup, or a lookup object keyed by one value.';

type MarkupNode = {
	type?: string;
	start?: number;
	test?: MarkupNode;
	consequent?: MarkupNode;
	alternate?: MarkupNode;
};

function unwrap(node: ts.Node): ts.Node {
	if (
		ts.isParenthesizedExpression(node) ||
		ts.isAsExpression(node) ||
		ts.isSatisfiesExpression(node) ||
		ts.isNonNullExpression(node)
	)
		return unwrap(node.expression);

	return node;
}

/** Whether this ternary is itself a part of an outer ternary. */
function in_ternary(node: ts.Node) {
	let parent = node.parent;

	while (parent && unwrap(parent) !== parent) parent = parent.parent;

	return parent !== undefined && ts.isConditionalExpression(parent);
}

function script_lines(file: string, source: string) {
	const lines: number[] = [];

	for (const region of script_regions(file, source)) {
		const visit = (node: ts.Node) => {
			if (
				ts.isConditionalExpression(node) &&
				!in_ternary(node) &&
				[node.condition, node.whenTrue, node.whenFalse].some((part) =>
					ts.isConditionalExpression(unwrap(part)),
				)
			)
				lines.push(line_of(source, region, node));
			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return lines;
}

/** Template expressions, which script_regions leaves out. */
function markup_lines(file: string, source: string) {
	if (!file.endsWith('.svelte')) return [];
	const lines: number[] = [];

	const visit = (value: unknown, inside: boolean) => {
		if (!value || typeof value !== 'object') return;

		if (Array.isArray(value)) {
			for (const child of value) visit(child, inside);

			return;
		}

		const node = value as MarkupNode;
		const ternary = node.type === 'ConditionalExpression';

		if (
			ternary &&
			!inside &&
			[node.test, node.consequent, node.alternate].some(
				(part) => part?.type === 'ConditionalExpression',
			)
		)
			lines.push(source.slice(0, node.start).split('\n').length);

		for (const [key, child] of Object.entries(node))
			if (key !== 'metadata') visit(child, ternary);
	};

	visit(
		parse(source, { modern: true, filename: file }).fragment,
		false,
	);

	return lines;
}

/**
 * A ternary is one either/or; a chain of them hides the branches.
 * Returns the line of each outermost ternary that has another ternary
 * directly in its condition or a branch, in scripts and Svelte markup.
 */
export function nested_ternary_lines(
	file: string,
	source: string,
): number[] {
	return [
		...script_lines(file, source),
		...markup_lines(file, source),
	].sort((a, b) => a - b);
}
