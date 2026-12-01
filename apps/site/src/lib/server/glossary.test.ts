import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { glossary } from './glossary.ts';

const file = resolve(
	import.meta.dirname,
	'../../../../../docs/glossary.md',
);

// The formatter may re-wrap the page; compare its words.
const words = (text: string) => text.split(/\s+/).filter(Boolean);

test('docs/glossary.md matches the docs', () => {
	if (process.env.WERKER_WRITE_GLOSSARY)
		writeFileSync(file, glossary());

	const written = existsSync(file) ? readFileSync(file, 'utf8') : '';

	expect(
		words(written),
		'docs/glossary.md is stale: run pnpm docs:glossary',
	).toEqual(words(glossary()));
});
