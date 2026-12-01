import { expect, test } from 'vitest';
import { doc_url } from './docs-site.ts';

test('a doc opens on the site, and other files do not', () => {
	expect(
		doc_url('apps/site/src/content/docs/engineering/ui.md'),
	).toBe('https://werker.cloud/docs/engineering/ui');
	expect(doc_url('packages/ui/README.md')).toBeUndefined();
});
