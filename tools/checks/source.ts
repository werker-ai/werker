import { parse } from 'svelte/compiler';
import ts from 'typescript';

export type SourceImport = {
	specifier: string;
	line: number;
};

export function collect_imports(file: string, source: string) {
	const imports: SourceImport[] = [];
	let regions = [{ start: 0, end: source.length }];
	if (file.endsWith('.svelte')) {
		const root = parse(source, { modern: true, filename: file });
		regions = [root.module, root.instance].flatMap((script) => {
			if (!script) return [];
			const content = script.content;
			// Svelte supplies offsets that ESTree's Program type omits.
			if (
				!('start' in content) ||
				typeof content.start !== 'number' ||
				!('end' in content) ||
				typeof content.end !== 'number'
			) {
				throw new Error(
					'Svelte script source offsets are unavailable.',
				);
			}
			return [{ start: content.start, end: content.end }];
		});
	}

	for (const region of regions) {
		const parsed = ts.createSourceFile(
			file,
			source.slice(region.start, region.end),
			ts.ScriptTarget.Latest,
			true,
			file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
		);

		function visit(node: ts.Node) {
			let specifier: ts.Expression | undefined;
			if (
				ts.isImportDeclaration(node) ||
				ts.isExportDeclaration(node)
			) {
				specifier = node.moduleSpecifier;
			} else if (
				ts.isCallExpression(node) &&
				(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
					(ts.isIdentifier(node.expression) &&
						node.expression.text === 'require'))
			) {
				specifier = node.arguments[0];
			} else if (
				ts.isImportTypeNode(node) &&
				ts.isLiteralTypeNode(node.argument)
			) {
				specifier = node.argument.literal;
			}

			if (specifier && ts.isStringLiteralLike(specifier)) {
				const position = region.start + specifier.getStart(parsed);
				imports.push({
					specifier: specifier.text,
					line: source.slice(0, position).split('\n').length,
				});
			}
			ts.forEachChild(node, visit);
		}

		visit(parsed);
	}
	return imports;
}
