<script lang="ts">
	import { app_copy } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import { setMode, userPrefersMode } from 'mode-watcher';

	type Theme = 'light' | 'dark' | 'system';

	const themes: { value: Theme; label: string }[] = [
		{ value: 'light', label: app_copy.light },
		{ value: 'dark', label: app_copy.dark },
		{ value: 'system', label: app_copy.system },
	];

	const chosen = $derived(userPrefersMode.current);
</script>

<!-- Fixed colours: each preview shows its theme, whatever is active. -->
{#snippet preview(dark: boolean)}
	<div
		class={[
			'flex h-20 gap-1.5 p-2',
			dark ? 'bg-zinc-900' : 'bg-zinc-100',
		]}
	>
		<div
			class={['w-1/4 rounded-sm', dark ? 'bg-zinc-800' : 'bg-white']}
		></div>
		<div class="flex flex-1 flex-col gap-1.5">
			<div
				class={[
					'h-2 w-2/3 rounded-sm',
					dark ? 'bg-zinc-700' : 'bg-zinc-300',
				]}
			></div>
			<div
				class={[
					'flex-1 rounded-sm',
					dark ? 'bg-zinc-800' : 'bg-white',
				]}
			></div>
		</div>
	</div>
{/snippet}

<div
	role="radiogroup"
	aria-label={app_copy.theme}
	class="grid gap-3 sm:grid-cols-3"
>
	{#each themes as theme (theme.value)}
		{const selected = $derived(chosen === theme.value)}
		<button
			type="button"
			role="radio"
			aria-checked={selected}
			onclick={() => setMode(theme.value)}
			class={[
				'overflow-hidden rounded-lg border text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
				selected
					? 'border-primary ring-1 ring-primary'
					: 'hover:border-ring',
			]}
		>
			{#if theme.value === 'system'}
				<div class="grid grid-cols-2">
					{@render preview(false)}
					{@render preview(true)}
				</div>
			{:else}
				{@render preview(theme.value === 'dark')}
			{/if}
			<div
				class="flex items-center justify-between border-t px-3 py-2 text-sm"
			>
				{theme.label}
				{#if selected}<CheckIcon class="size-4" />{/if}
			</div>
		</button>
	{/each}
</div>
