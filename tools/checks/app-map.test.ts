import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { app_map, app_map_source } from './app-map.ts';

const file = join(
	import.meta.dirname,
	'..',
	'..',
	'apps',
	'app',
	'src',
	'lib',
	'maps',
	'app-map.generated.ts',
);

// The formatter changes quotes, commas and line breaks; compare the rest.
const plain = (text: string) => text.replace(/[\s'",]/g, '');

await test('the web app map matches the boundary policy', () => {
	if (process.env.WERKER_WRITE_APP_MAP)
		writeFileSync(file, app_map_source());

	const written = existsSync(file) ? readFileSync(file, 'utf8') : '';

	assert.equal(
		plain(written),
		plain(app_map_source()),
		'apps/app/src/lib/maps/app-map.generated.ts is stale: run pnpm docs:maps',
	);
});

await test('lists each package with what it may depend on', () => {
	const map = app_map();

	assert.deepEqual(map['@werkerai/app']?.depends_on, [
		'@werkerai/core',
		'@werkerai/domain',
		'@werkerai/rules',
		'@werkerai/scripts',
		'@werkerai/ui',
	]);
	assert.deepEqual(map['@werkerai/db']?.owns, ['pg']);
	assert.deepEqual(map['@werkerai/runtime']?.owns, [
		'@earendil-works/pi-codemode',
		'@earendil-works/*',
	]);
	assert.equal(map.werker, undefined);
});
