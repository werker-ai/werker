<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import { account_parts } from '#lib/run/account.js';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import type { StepAccount } from '@werkerai/domain';

	/**
	 * What a step, or a whole run, said it checked, assumed and worked
	 * around. Parts with nothing in them are left out.
	 */
	let { account }: { account: StepAccount } = $props();

	const shown = $derived(
		account_parts.filter((part) => account[part].length > 0),
	);
</script>

<dl class="grid min-w-0 gap-3 text-sm">
	{#each shown as part (part)}
		<div
			class={[
				'grid min-w-0 gap-1.5',
				part === 'worked_around' &&
					'rounded-md border border-warning/50 bg-warning/5 p-3',
			]}
			data-part={part}
		>
			<dt
				class={[
					'flex items-center gap-1.5 text-xs font-medium',
					part === 'worked_around'
						? 'text-warning'
						: 'text-muted-foreground',
				]}
			>
				{#if part === 'worked_around'}
					<TriangleAlertIcon class="size-3.5" aria-hidden="true" />
				{/if}
				{runs_copy.account_part[part]}
			</dt>
			<dd class="min-w-0">
				<ul class="grid list-disc gap-1 ps-5">
					{#each account[part] as line (line)}
						<li class="wrap-anywhere">{line}</li>
					{/each}
				</ul>
			</dd>
		</div>
	{/each}
</dl>
