import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { registry_page } from './registry-page.ts';

const page = join(
	import.meta.dirname,
	'../../../apps/site/src/content/docs/engineering/registry.md',
);

// The formatter may re-wrap the page; compare its words.
const words = (text: string) => text.split(/\s+/).filter(Boolean);

test('the registry page matches the registry', () => {
	if (process.env.WERKER_WRITE_REGISTRY_PAGE)
		writeFileSync(page, registry_page());

	const written = existsSync(page) ? readFileSync(page, 'utf8') : '';

	expect(
		words(written),
		'the registry page is stale: run pnpm docs:registry',
	).toEqual(words(registry_page()));
});
