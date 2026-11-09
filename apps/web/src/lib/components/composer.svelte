<script lang="ts" module>
	export type ComposerKind = 'auto' | 'agent' | 'workflow';
</script>

<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { new_copy } from '#lib/messaging.js';
	import type { queue_run } from '#lib/runs.remote.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import CheckIcon from '@lucide/svelte/icons/check';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type { RunModel } from '@werkerai/domain';

	let {
		form,
		models,
		capabilities = [],
	}: {
		/** The remote form; it holds the description, model and kind. */
		form: typeof queue_run;
		models: readonly RunModel[];
		/** Tools every run can use, as `name@version`. */
		capabilities?: readonly string[];
	} = $props();

	let model_open = $state(false);
	let textarea = $state<HTMLTextAreaElement | null>(null);

	const fields = $derived(form.fields);
	const kinds: ComposerKind[] = ['auto', 'agent', 'workflow'];
	const description = $derived(
		String(fields.description.value() ?? ''),
	);
	const kind = $derived<ComposerKind>(fields.kind.value() ?? 'auto');
	// No default model setting yet, so start on the first offered.
	const model_id = $derived(
		fields.model_id.value() || (models[0]?.id ?? ''),
	);
	const model = $derived(models.find((m) => m.id === model_id));
	const adapters = $derived([
		...new Set(models.map((m) => m.adapter)),
	]);
	const issues = $derived(fields.allIssues() ?? []);
	const can_submit = $derived(
		description.trim().length > 0 && !!model && form.pending === 0,
	);

	// Enter submits; Shift+Enter adds a new line.
	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();
		if (can_submit) textarea?.form?.requestSubmit();
	}

	/** Puts text in the box and focuses it, for starter ideas. */
	export function fill(text: string) {
		fields.description.set(text);
		textarea?.focus();
	}
</script>

<form
	{...form}
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for="description">{new_copy.heading}</label>
	<textarea
		bind:this={textarea}
		{...fields.description.as('text')}
		id="description"
		rows="3"
		placeholder={new_copy.placeholder}
		class="block field-sizing-content max-h-80 min-h-20 w-full resize-none bg-transparent px-4 pt-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
		onkeydown={on_keydown}></textarea>
	{#each issues as issue, index (index)}
		<p class="px-4 pt-1 text-sm text-destructive" role="alert">
			{issue.message}
		</p>
	{/each}
	<input {...fields.model_id.as('hidden', model_id)} />
	<input {...fields.kind.as('hidden', kind)} />

	<div class="flex items-center gap-1 px-2 pb-2">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						variant="ghost"
						size="sm"
						class="text-muted-foreground"
						{...props}
					>
						{new_copy.kinds[kind].label}
						<ChevronDownIcon class="opacity-50" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="w-56">
				<DropdownMenu.Label class="text-xs text-muted-foreground">
					{new_copy.kind}
				</DropdownMenu.Label>
				<DropdownMenu.RadioGroup
					value={kind}
					onValueChange={(value) =>
						fields.kind.set(value as ComposerKind)}
				>
					{#each kinds as value (value)}
						<DropdownMenu.RadioItem {value}>
							<div class="grid">
								<span>{new_copy.kinds[value].label}</span>
								<span class="text-xs text-muted-foreground">
									{new_copy.kinds[value].description}
								</span>
							</div>
						</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Content>
		</DropdownMenu.Root>

		<Popover.Root bind:open={model_open}>
			<Popover.Trigger>
				{#snippet child({ props })}
					<Button
						variant="ghost"
						size="sm"
						class="max-w-56 text-muted-foreground"
						{...props}
					>
						<span class="truncate"
							>{model?.label ?? new_copy.model}</span
						>
						<ChevronDownIcon class="opacity-50" />
					</Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content
				align="start"
				class="w-72 p-0"
				onCloseAutoFocus={(event) => {
					// Back to typing, not to the model button.
					event.preventDefault();
					textarea?.focus();
				}}
			>
				<Command.Root>
					<Command.Input placeholder={new_copy.search_models} />
					<Command.List>
						<Command.Empty>
							{models.length === 0
								? new_copy.no_models
								: new_copy.no_matching_models}
						</Command.Empty>
						{#each adapters as adapter (adapter)}
							<Command.Group heading={adapter}>
								{#each models.filter((m) => m.adapter === adapter) as item (item.id)}
									<Command.Item
										value={`${item.label} ${item.adapter} ${item.id}`}
										onSelect={() => {
											fields.model_id.set(item.id);
											model_open = false;
										}}
									>
										<CheckIcon
											class={item.id === model_id ? '' : 'invisible'}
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

		{#if capabilities.length > 0}
			<Popover.Root>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button
							variant="ghost"
							size="sm"
							class="text-muted-foreground"
							{...props}
						>
							<WrenchIcon />
							{new_copy.tools(capabilities.length)}
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content
					align="start"
					class="grid w-64 gap-2 text-sm"
				>
					<p class="text-muted-foreground">
						{new_copy.tools_description}
					</p>
					<div class="flex flex-wrap gap-1">
						{#each capabilities as capability (capability)}
							<Badge variant="secondary">{capability}</Badge>
						{/each}
					</div>
				</Popover.Content>
			</Popover.Root>
		{/if}

		<Button
			type="submit"
			class="ms-auto size-8 rounded-full"
			size="icon"
			disabled={!can_submit}
			aria-label={new_copy.submit}
		>
			<ArrowUpIcon />
		</Button>
	</div>
</form>
