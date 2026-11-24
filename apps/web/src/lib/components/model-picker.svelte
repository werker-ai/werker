<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { model_picker_copy } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { RunModel } from '@werkerai/domain';

	let {
		models,
		value,
		onselect,
		variant = 'ghost',
		placeholder = model_picker_copy.model,
		none,
		align = 'start',
		onclose,
	}: {
		/** Chat models the tenant's connections offer, grouped by adapter. */
		models: readonly RunModel[];
		/** The selected model's ID. */
		value: string;
		onselect: (id: string) => void;
		variant?: 'ghost' | 'outline';
		/** What the trigger says while no model is selected. */
		placeholder?: string;
		/**
		 * Offers "no model" as the first choice, under this label; picking
		 * it selects ''. The trigger shows the label while none is selected.
		 */
		none?: string;
		/** Which edge of the trigger the list lines up with. */
		align?: 'start' | 'end';
		/** Where focus goes on close; by default back to the trigger. */
		onclose?: () => void;
	} = $props();

	let open = $state(false);
	const model = $derived(models.find((m) => m.id === value));

	const adapters = $derived([
		...new Set(models.map((m) => m.adapter)),
	]);
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{variant}
				size="sm"
				class="max-w-56 text-muted-foreground"
				aria-label={model_picker_copy.model}
				{...props}
			>
				<span class="truncate"
					>{model?.label ?? none ?? placeholder}</span
				>
				<ChevronDownIcon class="opacity-50" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		{align}
		class="w-72 p-0"
		onCloseAutoFocus={(event) => {
			if (!onclose) return;
			event.preventDefault();
			onclose();
		}}
	>
		<Command.Root>
			<Command.Input placeholder={model_picker_copy.search_models} />
			<Command.List>
				<Command.Empty>
					{models.length === 0
						? model_picker_copy.no_models
						: model_picker_copy.no_matching_models}
				</Command.Empty>
				{#if none}
					<Command.Group>
						<Command.Item
							value={none}
							onSelect={() => {
								onselect('');
								open = false;
							}}
						>
							<CheckIcon class={model ? 'invisible' : ''} />
							{none}
						</Command.Item>
					</Command.Group>
				{/if}
				{#each adapters as adapter (adapter)}
					<Command.Group heading={adapter}>
						{#each models.filter((m) => m.adapter === adapter) as item (item.id)}
							<Command.Item
								value={`${item.label} ${item.adapter} ${item.id}`}
								onSelect={() => {
									onselect(item.id);
									open = false;
								}}
							>
								<CheckIcon
									class={item.id === value ? '' : 'invisible'}
								/>
								{item.label}
							</Command.Item>
						{/each}
					</Command.Group>
				{/each}
			</Command.List>
		</Command.Root>
	</Popover.Content>
</Popover.Root>
