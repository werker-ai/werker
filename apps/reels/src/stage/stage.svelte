<script lang="ts">
	import * as Tooltip from '@werkerai/ui/tooltip';
	import { Layout, type Shown } from '@werkerai/app/reels';
	import { page } from '../kit/state.svelte.ts';
	import type { Director } from './director.svelte.ts';

	let {
		director,
		shown,
	}: {
		director: Director;
		shown: { current: Shown | undefined };
	} = $props();
</script>

<Tooltip.Provider>
	<svelte:boundary>
		<Layout data={page.data} params={page.params}>
			{#if shown.current}
				{#key page.url.pathname}
					<svelte:boundary>
						<shown.current data={page.data} params={page.params} />
						{#snippet pending()}{/snippet}
						{#snippet failed(error)}
							<pre data-reel-error>{String(error)}</pre>
						{/snippet}
					</svelte:boundary>
				{/key}
			{/if}
		</Layout>
		{#snippet pending()}{/snippet}
		{#snippet failed(error)}
			<pre data-reel-error>{String(error)}</pre>
		{/snippet}
	</svelte:boundary>
</Tooltip.Provider>

<div data-reel>
	{#if director.tab}
		<div class="tab">
			<div class="bar">
				<span class="label">{director.tab.title}</span>
				<span class="address">{director.tab.address}</span>
			</div>
			<iframe
				data-reel-tab
				title="Browser tab"
				src={director.tab.src}
			></iframe>
		</div>
	{/if}
	{#if director.card}
		<div class="card">{director.card}</div>
	{/if}
	<svg
		class={['cursor', { pressed: director.cursor.pressed }]}
		style:translate="{director.cursor.x}px {director.cursor.y}px"
		viewBox="0 0 24 24"
		width="26"
		height="26"
	>
		<path
			d="M4 2l16 9.5-7 1.6L9.500 20z"
			fill="#111"
			stroke="#fff"
			stroke-width="1.6"
			stroke-linejoin="round"
		/>
	</svg>
</div>

<style>
	[data-reel] {
		position: fixed;
		inset: 0;
		z-index: 99999;
		pointer-events: none;
	}
	.tab {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template: 48px 1fr / minmax(0, 1fr);
		background: var(--background);
		pointer-events: auto;
		animation: tab 350ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 14px;
		background: var(--muted);
		border-bottom: 1px solid var(--border);
		color: var(--foreground);
		font-size: 14px;
	}
	.label {
		padding: 6px 14px;
		white-space: nowrap;
		border-radius: 8px 8px 0 0;
		background: var(--background);
		font-weight: 500;
	}
	.address {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 6px 14px;
		border-radius: 999px;
		background: var(--background);
		font-family: var(--font-mono, monospace);
		font-size: 13px;
		color: var(--muted-foreground);
	}
	iframe {
		width: 100%;
		height: 100%;
		border: 0;
		display: block;
	}
	@keyframes tab {
		from {
			opacity: 0;
			translate: 0 24px;
		}
	}
	.cursor {
		position: absolute;
		margin: -2px 0 0 -4px;
		filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.35));
		transform-origin: 4px 2px;
		/* Its own layer: a move does not lay out or paint the page. */
		top: 0;
		left: 0;
		will-change: translate;
		transition: scale 90ms;
	}
	.cursor.pressed {
		scale: 0.8;
	}
	.card {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: var(--background);
		color: var(--foreground);
		font-family: var(--font-display);
		font-size: 88px;
		font-weight: 600;
		letter-spacing: -0.04em;
		animation: card 300ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	@keyframes card {
		from {
			opacity: 0;
			scale: 1.06;
		}
	}
</style>
