import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navigation_lines } from './navigation.ts';

await test('rejects the deprecated import, namespace access and navigation option', () => {
	const script = [
		"import { invalidateAll as refresh } from '$app/navigation';",
		"nav['invalidateAll']();",
		"goto('/', { invalidateAll: true });",
	].join('\n');

	assert.deepEqual(
		navigation_lines('navigation.ts', script),
		[1, 2, 3],
	);
	assert.deepEqual(
		navigation_lines(
			'page.svelte',
			`<script>\n${script}\n</script>\n<button onclick={() => goto('/', { invalidateAll: true })}>Go</button>`,
		),
		[2, 3, 4, 6],
	);
});

await test('allows refreshAll, comments and template text', () => {
	assert.deepEqual(
		navigation_lines(
			'page.svelte',
			`<script>// invalidateAll()
		import { goto, refreshAll } from '$app/navigation';
	</script><button onclick={() => goto('/', { refreshAll: true })}>invalidateAll</button>`,
		),
		[],
	);
});
