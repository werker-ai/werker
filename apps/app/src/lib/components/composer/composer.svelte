<script lang="ts">
	import AttachButton from '#lib/components/composer/attach-button.svelte';
	import AttachmentChips from '#lib/components/composer/attachment-chips.svelte';
	import { Attachments } from '#lib/components/composer/attachments.svelte.js';
	import DictationButton from '#lib/components/composer/dictation-button.svelte';
	import DropOverlay from '#lib/components/composer/drop-overlay.svelte';
	import {
		keep_model,
		last_model,
	} from '#lib/components/composer/last-model.js';
	import MentionMirror from '#lib/components/composer/mention-mirror.svelte';
	import PickedChips from '#lib/components/composer/picked-chips.svelte';
	import SchedulePick from '#lib/components/composer/schedule-pick.svelte';
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { TriggerMenu } from '#lib/components/trigger-menu/menu-state.svelte.js';
	import TriggerMenuList from '#lib/components/trigger-menu/trigger-menu.svelte';
	import {
		command_groups,
		mention_groups,
		no_picks,
		picked_chips,
		picked_handles,
		schedule_field,
		with_pick,
		with_schedule,
		without_chip,
		type Mentionable,
		type PickOption,
		type Picks,
	} from '#lib/mentions/new-picks.js';
	import { new_copy, picks_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import type { queue_run } from '#lib/remote/runs.remote.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type { AttachmentLimits, RunModel } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as DropdownMenu from '@werkerai/ui/dropdown-menu';
	import * as Popover from '@werkerai/ui/popover';
	import { onMount, tick, untrack } from 'svelte';

	let {
		form,
		models,
		capabilities = [],
		ideas = [],
		preferred_model,
		dictation = false,
		mentionable = {
			connections: [],
			agents: [],
			workflows: [],
			projects: [],
			starters: [],
		},
		picked = no_picks,
		attachment_limits = null,
	}: {
		/** The remote form; it holds the description and model. */
		form: typeof queue_run;
		models: readonly RunModel[];
		/** Tools every run can use, as `name@version`. */
		capabilities?: readonly string[];
		/** Example descriptions, offered in a menu beside the tools. */
		ideas?: readonly string[];
		/** Whether the workspace has a dictation model: shows the microphone. */
		dictation?: boolean;
		preferred_model?: string | null | undefined;
		/** What `@` offers: what the workspace has that the person may use. */
		mentionable?: Mentionable;
		/** What is picked when the page opens, such as `/new?starter=`. */
		picked?: Picks;
		/** What may be attached; null: no attaching. */
		attachment_limits?: AttachmentLimits | null;
	} = $props();

	let textarea = $state<HTMLTextAreaElement | null>(null);
	let file_input = $state<HTMLInputElement | null>(null);

	const attachments = new Attachments(
		() => attachment_limits,
		() => file_input,
	);

	// The viewer's time zone, so work that repeats is scheduled in their
	// own time. The server does not know it; it is read once mounted.
	let time_zone = $state('');

	// While words are being heard they are written into the box, so
	// typing there is off until dictation ends.
	let listening = $state(false);

	// The model last picked in this browser; read once mounted.
	let kept_model = $state<string | null>(null);

	onMount(() => {
		time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		kept_model = last_model(models);
	});

	const fields = $derived(form.fields);

	const description = $derived(
		String(fields.description.value() ?? ''),
	);

	// The picked model, else the one last picked here, else the first.
	const model_id = $derived(
		fields.model_id.value() ||
			models.find((m) => m.id === preferred_model)?.id ||
			kept_model ||
			(models[0]?.id ?? ''),
	);

	const model = $derived(models.find((m) => m.id === model_id));

	// What stops sending: the files attached, then the form's issues.
	const problems = $derived([
		...(attachments.problem ? [attachments.problem] : []),
		...(fields.allIssues() ?? []).map((issue) => issue.message),
	]);

	const can_submit = $derived(
		description.trim().length > 0 &&
			!!model &&
			form.pending === 0 &&
			!listening &&
			attachments.ready,
	);

	// What was picked from the @ and / menus. It is sent as fields of
	// its own; the description is never read for it.
	let picks = $state<Picks>(untrack(() => picked));

	/** The /schedule picker is open. */
	let scheduling = $state(false);

	const mentions = $derived(mention_groups(mentionable));
	const chips = $derived(picked_chips(picks));
	const handles = $derived(picked_handles(picks));

	// How far the text box is scrolled, for the badges behind it.
	let scroll_top = $state(0);

	const menu = new TriggerMenu<PickOption>({
		id: 'new',
		groups: (kind) =>
			kind === 'mention' ? mentions : command_groups,
		pick: (option, kind) => {
			if (option.pick.type === 'schedule') scheduling = true;
			else picks = with_pick(picks, option.pick);

			// A mention stays in the sentence; a command is not part of it.
			return kind === 'mention' ? `@${option.handle}` : '';
		},
		write: (text) => fields.description.set(text),
		element: () => textarea,
	});

	async function close_schedule() {
		scheduling = false;
		await tick();
		textarea?.focus();
	}

	// Enter submits; Shift+Enter adds a new line. With the menu open,
	// Enter picks from it instead.
	function on_keydown(event: KeyboardEvent) {
		if (menu.keydown(event)) return;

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
	enctype="multipart/form-data"
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for="description">{new_copy.heading}</label>
	<div class="relative">
		<MentionMirror
			text={description}
			{handles}
			{scroll_top}
			class="px-4 pt-3 text-base md:text-sm"
		/>
		<textarea
			bind:this={textarea}
			{...fields.description.as('text')}
			{...menu.props}
			id="description"
			rows="3"
			placeholder={new_copy.placeholder}
			aria-describedby="description-hint"
			readonly={listening}
			class="relative block field-sizing-content max-h-80 min-h-20 w-full resize-none scrollbar-gutter-stable bg-transparent px-4 pt-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
			onkeydown={on_keydown}
			onpaste={(event) => attachments.paste(event)}
			onscroll={(event) =>
				(scroll_top = event.currentTarget.scrollTop)}
			oninput={() => menu.sync()}
			onkeyup={() => menu.sync()}
			onclick={() => menu.sync()}
			onblur={() => menu.close()}></textarea>
		<TriggerMenuList
			{menu}
			label={menu.kind === 'command'
				? picks_copy.command_menu
				: picks_copy.mention_menu}
		/>
	</div>
	<p id="description-hint" class="sr-only">{picks_copy.hint}</p>
	<DropOverlay {attachments} />
	{#each problems as problem, index (index)}
		<p class="px-4 pt-1 text-sm text-destructive" role="alert">
			{problem}
		</p>
	{/each}
	<input {...fields.model_id.as('hidden', model_id)} />
	{#if attachments.enabled}
		<input
			bind:this={file_input}
			{...fields.attachments.as('file multiple')}
			hidden
		/>
	{/if}
	<input {...fields.time_zone.as('hidden', time_zone)} />
	{#each picks.connections as item, index (item.id)}
		<input {...fields.connection_ids[index]!.as('hidden', item.id)} />
	{/each}
	{#each picks.agents as item, index (item.id)}
		<input {...fields.agent_ids[index]!.as('hidden', item.id)} />
	{/each}
	{#each picks.workflows as item, index (item.id)}
		<input {...fields.workflow_ids[index]!.as('hidden', item.id)} />
	{/each}
	{#if picks.project}
		<input {...fields.project_id.as('hidden', picks.project.id)} />
	{/if}
	{#if picks.starter}
		<input {...fields.starter_id.as('hidden', picks.starter.id)} />
	{/if}
	{#if picks.kind}
		<input {...fields.kind.as('hidden', picks.kind)} />
	{/if}
	{#if picks.now}
		<input {...fields.now.as('hidden', 'on')} />
	{/if}
	{#if picks.schedule}
		<input
			{...fields.schedule.as(
				'hidden',
				schedule_field(picks.schedule),
			)}
		/>
	{/if}
	{#if scheduling || chips.length > 0 || attachments.list.length > 0}
		<!-- Slides open and shut, so the box changes height smoothly. -->
		<div class="grid gap-2 px-3 pt-1 pb-2" transition:slide_open>
			{#if scheduling}
				<SchedulePick
					schedule={picks.schedule}
					{time_zone}
					onset={(schedule) => {
						picks = with_schedule(picks, schedule);
						void close_schedule();
					}}
					oncancel={close_schedule}
				/>
			{/if}
			<PickedChips
				{chips}
				onremove={(key) => {
					picks = without_chip(picks, key);
					textarea?.focus();
				}}
			/>
			<AttachmentChips
				{attachments}
				onremove={() => textarea?.focus()}
			/>
		</div>
	{/if}

	<div class="flex items-center gap-1 px-2 pb-2">
		<ModelPicker
			{models}
			value={model_id}
			onselect={(id) => {
				fields.model_id.set(id);
				keep_model(id);
			}}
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
			<AttachButton {attachments} />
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
