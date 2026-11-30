import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { remote_functions } from './remote-source.ts';

const lib = fileURLToPath(
	new URL('../../../web/src/lib/', import.meta.url),
);

test('reads each kind of remote function', () => {
	expect(
		remote_functions(
			[
				'export const a = query(() => 1);',
				'export const b = query.live(async function* () {});',
				'export const c = form(',
				'export const d = command(id, async () => {});',
				'const own = query(() => 1);',
			].join('\n'),
		),
	).toEqual([
		{ name: 'a', kind: 'query' },
		{ name: 'b', kind: 'query' },
		{ name: 'c', kind: 'form' },
		{ name: 'd', kind: 'command' },
	]);
});

test('stands in for everything the app’s remote files export', () => {
	const files = globSync('**/*.remote.ts', { cwd: lib });
	expect(files.length).toBeGreaterThan(0);

	for (const file of files) {
		const source = readFileSync(`${lib}${file}`, 'utf8');

		const exported = [
			...source.matchAll(
				/^export (?:const|function|async function) (\w+)/gm,
			),
		].map(([, name]) => name);

		expect(
			remote_functions(source).map(({ name }) => name),
			file,
		).toEqual(exported);
	}
});
