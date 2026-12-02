<script lang="ts" generics="Option extends MenuOption">
	import type { MenuOption } from '#lib/mentions/trigger-menu.js';
	import type { TriggerMenu } from './menu-state.svelte.js';

	let {
		menu,
		label,
		side = 'bottom',
	}: {
		menu: TriggerMenu<Option>;
		/** What the list is, for a screen reader. */
		label: string;
		/** Above the text box where nothing is below it on the page. */
		side?: 'top' | 'bottom';
	} = $props();
</script>

<!--
	The list of a composer's @ or / menu. Its parent is the positioned
	box around the text box, which keeps the focus: the keyboard is
	handled there (menu-state.svelte.ts), and a press here must not
	take the focus away.
-->
{#if menu.open}
	<div
		id={menu.list_id}
		role="listbox"
		aria-label={label}
		class={[
			'absolute inset-x-2 z-50 max-h-64 scroll-py-1 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md sm:right-auto sm:w-80',
			side === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
		]}
	>
		{#each menu.groups as group, index (group.heading)}
			<div
				role="group"
				aria-labelledby="{menu.list_id}-group-{index}"
			>
				<div
					id="{menu.list_id}-group-{index}"
					class="px-2 py-1.5 text-xs font-medium text-muted-foreground"
				>
					{group.heading}
				</div>
				{#each group.options as option (option.id)}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div
						id={menu.option_id(option)}
						role="option"
						tabindex="-1"
						aria-selected={menu.active?.id === option.id}
						class="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none aria-selected:bg-accent aria-selected:text-accent-foreground"
						onmousedown={(event) => event.preventDefault()}
						onmousemove={() => menu.highlight(option)}
						onclick={() => menu.pick(option)}
					>
						<span class="min-w-0 truncate">{option.label}</span>
						{#if option.hint}
							<span
								class="ms-auto shrink-0 text-xs text-muted-foreground"
							>
								{option.hint}
							</span>
						{/if}
					</div>
				{/each}
			</div>
		{/each}
	</div>
{/if}
