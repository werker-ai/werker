import { parse } from 'svelte/compiler';
import ts from 'typescript';
import * as v from 'valibot';
import { line_of, script_regions } from './source.ts';

const deprecated = 'invalidateAll';

export const navigation_message =
	'Use refreshAll instead of the deprecated invalidateAll function or navigation option.';

/** Svelte's AST includes both scripts and inline template expressions. */
function component_lines(
	file: string,
	source: string,
	lines: Set<number>,
) {
	const fields = v.record(v.string(), v.unknown());

	const pending: unknown[] = [
		parse(source, { modern: true, filename: file }),
	];

	while (pending.length) {
		const node = pending.pop();

		if (Array.isArray(node)) {
			pending.push(...node);
			continue;
		}

		if (!v.is(fields, node)) continue;

		if (
			((node.type === 'Identifier' && node.name === deprecated) ||
				(node.type === 'Literal' && node.value === deprecated)) &&
			v.is(v.number(), node.start)
		)
			lines.add(source.slice(0, node.start).split('\n').length);

		for (const [key, child] of Object.entries(node))
			if (key !== 'metadata') pending.push(child);
	}
}

export function navigation_lines(file: string, source: string) {
	if (!source.includes(deprecated)) return [];
	const lines = new Set<number>();

	if (file.endsWith('.svelte')) component_lines(file, source, lines);
	else
		for (const region of script_regions(file, source)) {
			const visit = (node: ts.Node) => {
				if (
					(ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
					node.text === deprecated
				)
					lines.add(line_of(source, region, node));
				ts.forEachChild(node, visit);
			};

			visit(region.parsed);
		}

	return [...lines].sort((a, b) => a - b);
}
