import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effect_lines } from './runes.ts';

const component = 'apps/web/src/routes/example.svelte';

await test('rejects every way of creating an effect', () => {
	for (const script of [
		'$effect(() => { count += 1; });',
		'$effect.pre(() => {});',
		'const stop = $effect.root(() => {});',
		'const run = $effect; run(() => {});',
	])
		assert.deepEqual(
			effect_lines(component, `<script lang="ts">${script}</script>`),
			[1],
			script,
		);
	assert.deepEqual(
		effect_lines(
			'apps/web/src/lib/client/state.svelte.ts',
			'export const tick = () => $effect(() => {});',
		),
		[1],
	);
});

await test('allows effect status queries, markup text and unrelated names', () => {
	for (const text of [
		'<script>const tracked = $effect.tracking();</script>',
		'<script>const waiting = $effect.pending();</script>',
		'<script>const label = "$effect"; state.$effect = 1;</script>',
		'<!-- <script>$effect(() => {});</script> --><p>$effect</p>',
	])
		assert.deepEqual(effect_lines(component, text), [], text);
});

await test('reports the line of the effect', () => {
	assert.deepEqual(
		effect_lines(
			component,
			'<script lang="ts">\n\tlet count = 0;\n\t$effect(() => {});\n</script>',
		),
		[3],
	);
});
