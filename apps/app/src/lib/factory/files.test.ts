import { expect, test } from 'vitest';
import { readable_first } from './files.ts';

test('files under hidden folders come after the rest', () => {
	expect(
		readable_first([
			{ path: '.svelte-kit/output/a.js' },
			{ path: 'src/routes/+page.svelte' },
			{ path: '.env.example' },
			{ path: 'package.json' },
		]).map((file) => file.path),
	).toEqual([
		'src/routes/+page.svelte',
		'package.json',
		'.svelte-kit/output/a.js',
		'.env.example',
	]);
});
