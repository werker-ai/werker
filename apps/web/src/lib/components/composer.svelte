<script lang="ts">
	import DictationButton from '#lib/components/dictation-button.svelte';
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { new_copy } from '#lib/messaging.js';
	import type { queue_run } from '#lib/runs.remote.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type { RunModel } from '@werkerai/domain';
	import { onMount } from 'svelte';

	let {
		form,
		models,
		capabilities = [],
		ideas = [],
		dictation = false,
	}: {
		/** The remote form; it holds the description and model. */
		form: typeof queue_run;
		models: readonly RunModel[];
		/** Tools every run can use, as `name@version`. */
		capabilities?: readonly string[];
		/** Example descriptions, offered in a menu beside the tools. */
		ideas?: readonly string[];
		/** Whether the tenant has a dictation model: shows the microphone. */
		dictation?: boolean;
	} = $props();

	let textarea = $state<HTMLTextAreaElement | null>(null);

	// The viewer's time zone, so work that repeats is scheduled in their
	// own time. The server does not know it; it is read once mounted.
	let time_zone = $state('');

	// While words are being heard they are written into the box, so
	// typing there is off until dictation ends.
	let listening = $state(false);

	onMount(() => {
		time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	});

	const fields = $derived(form.fields);

	const description = $derived(
		String(fields.description.value() ?? ''),
	);

	// No default model setting yet, so start on the first offered.
	const model_id = $derived(
		fields.model_id.value() || (models[0]?.id ?? ''),
	);

	const model = $derived(models.find((m) => m.id === model_id));
	const issues = $derived(fields.allIssues() ?? []);

	const can_submit = $derived(
		description.trim().length > 0 &&
			!!model &&
			form.pending === 0 &&
			!listening,
	);

	// Enter submits; Shift+Enter adds a new line.
	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
	}

	/** Puts an idea, or what was dictated, in the box, ready to edit or send. */
	function fill(text: string) {
		fields.description.set(text);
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
		readonly={listening}
		class="block field-sizing-content max-h-80 min-h-20 w-full resize-none bg-transparent px-4 pt-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
		onkeydown={on_keydown}></textarea>
	{#each issues as issue, index (index)}
		<p class="px-4 pt-1 text-sm text-destructive" role="alert">
			{issue.message}
		</p>
	{/each}
	<input {...fields.model_id.as('hidden', model_id)} />
	<input {...fields.time_zone.as('hidden', time_zone)} />

	<div class="flex items-center gap-1 px-2 pb-2">
		<ModelPicker
			{models}
			value={model_id}
			onselect={(id) => fields.model_id.set(id)}
			onclose={() => textarea?.focus()}
		/>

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

		{#if ideas.length > 0}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							variant="ghost"
							size="sm"
							class="text-muted-foreground"
							{...props}
						>
							<LightbulbIcon />
							{new_copy.ideas}
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content
					align="start"
					class="w-96 max-w-[calc(100vw-2rem)]"
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						textarea?.focus();
					}}
				>
					<DropdownMenu.Label class="text-muted-foreground">
						{new_copy.ideas_description}
					</DropdownMenu.Label>
					{#each ideas as idea (idea)}
						<DropdownMenu.Item
							class="items-start whitespace-normal"
							onSelect={() => fill(idea)}
						>
							{idea}
						</DropdownMenu.Item>
					{/each}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}

		<div class="ms-auto flex items-center gap-1">
			{#if dictation}
				<DictationButton
					text={description}
					onchange={fill}
					bind:listening
				/>
			{/if}
			<Button
				type="submit"
				class="size-8 rounded-full"
				size="icon"
				disabled={!can_submit}
				aria-label={new_copy.submit}
			>
				<ArrowUpIcon />
			</Button>
		</div>
	</div>
</form>
