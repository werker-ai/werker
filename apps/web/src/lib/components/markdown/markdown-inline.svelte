<script lang="ts">
	import { safe_href } from '#lib/markdown.js';
	import type { Token } from 'marked';
	import * as v from 'valibot';
	import MarkdownInline from './markdown-inline.svelte';

	let { tokens }: { tokens: readonly Token[] } = $props();

	// Tokens with children; the rest carry only text.
	const children = (token: Token): Token[] =>
		'tokens' in token && Array.isArray(token.tokens)
			? token.tokens
			: [];

	const with_text = v.object({ text: v.string() });

	const text = (token: Token): string =>
		v.is(with_text, token) ? token.text : token.raw;
</script>

{#each tokens as token, index (index)}
	{#if token.type === 'strong'}
		<strong class="font-semibold"
			><MarkdownInline tokens={children(token)} /></strong
		>
	{:else if token.type === 'em'}
		<em><MarkdownInline tokens={children(token)} /></em>
	{:else if token.type === 'del'}
		<del><MarkdownInline tokens={children(token)} /></del>
	{:else if token.type === 'codespan'}
		<code class="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
			>{text(token)}</code
		>
	{:else if token.type === 'br'}
		<br />
	{:else if token.type === 'link'}
		{@const href = safe_href(token.href)}
		{#if href}
			<a
				{href}
				class="font-medium underline underline-offset-4"
				target={href.startsWith('#') ? undefined : '_blank'}
				rel="noopener noreferrer nofollow"
				><MarkdownInline tokens={children(token)} /></a
			>
		{:else}
			<MarkdownInline tokens={children(token)} />
		{/if}
	{:else if token.type === 'image'}
		<!-- Not loaded: an image URL from a model could carry data out. -->
		{@const href = safe_href(token.href)}
		{#if href}
			<a
				{href}
				class="underline underline-offset-4"
				target="_blank"
				rel="noopener noreferrer nofollow">{token.text || href}</a
			>
		{:else}
			{token.text}
		{/if}
	{:else if token.type === 'text' && children(token).length}
		<MarkdownInline tokens={children(token)} />
	{:else}
		{text(token)}
	{/if}
{/each}
