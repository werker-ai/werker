<script lang="ts">
	import { picks_copy } from '#lib/messaging.js';
	import { chip_change } from '#lib/motion.js';
	import type { Chip } from '#lib/mentions/new-picks.js';
	import XIcon from '@lucide/svelte/icons/x';
	import { Badge } from '@werkerai/ui/badge';

	let {
		chips,
		onremove,
	}: {
		chips: readonly Chip[];
		/** Takes one back; without it the chips only show what was picked. */
		onremove?: (key: string) => void;
	} = $props();
</script>

<!-- What was picked from the @ and / menus, each removable. -->
{#if chips.length > 0}
	<ul class="flex flex-wrap gap-1.5" aria-label={picks_copy.picked}>
		{#each chips as chip (chip.key)}
			<li transition:chip_change>
				<Badge variant="secondary" class="max-w-full gap-1">
					<span class="min-w-0 truncate">{chip.label}</span>
					{#if onremove}
						<button
							type="button"
							class="-me-1 rounded-full p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							aria-label={picks_copy.remove(chip.label)}
							onclick={() => onremove(chip.key)}
						>
							<XIcon class="size-3" />
						</button>
					{/if}
				</Badge>
			</li>
		{/each}
	</ul>
{/if}
