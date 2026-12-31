<!-- The text box a change to a starter is asked in: the factory chat's composer look, with `@` offering the starter's members. -->
<script lang="ts">
	import MentionMirror from '#lib/components/composer/mention-mirror.svelte';
	import { TriggerMenu } from '#lib/components/trigger-menu/menu-state.svelte.js';
	import TriggerMenuList from '#lib/components/trigger-menu/trigger-menu.svelte';
	import { starters_copy } from '#lib/messaging.js';
	import type {
		MenuGroup,
		MenuOption,
	} from '#lib/mentions/trigger-menu.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { mention_handle } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import { Textarea } from '@werkerai/ui/textarea';
	import { tick } from 'svelte';

	let {
		members,
		ask,
		text = $bindable(''),
		words = {},
	}: {
		members: readonly { name: string }[];
		/** Asks for the change; the box empties once it is accepted. */
		ask: (request: string) => Promise<void>;
		text?: string;
		words?: Partial<
			Record<
				| 'ask'
				| 'ask_label'
				| 'ask_placeholder'
				| 'stale'
				| 'no_changes'
				| 'failed_hint'
				| 'read_only',
				string
			>
		>;
	} = $props();

	const copy = $derived({ ...starters_copy, ...words });

	const id = $props.id();
	let textarea = $state<HTMLTextAreaElement | null>(null);
	let pending = $state(false);
	let failure = $state('');
	let scroll_top = $state(0);

	const handles = $derived(
		members.map((member) => mention_handle(member.name)),
	);

	const mentions = $derived<MenuGroup[]>(
		members.length
			? [
					{
						heading: copy.mention_menu,
						options: members.map((member, index) => ({
							id: `member-${index}`,
							label: member.name,
							handle: mention_handle(member.name),
							hint: `@${mention_handle(member.name)}`,
						})),
					},
				]
			: [],
	);

	const menu = new TriggerMenu<MenuOption>({
		id: `${id}-ask`,
		groups: (kind) => (kind === 'mention' ? mentions : []),
		pick: (option) => `@${option.handle}`,
		write: (value) => (text = value),
		element: () => textarea,
	});

	const can_submit = $derived(!!text.trim() && !pending);

	// With the menu open, Enter picks from it instead of asking.
	function on_keydown(event: KeyboardEvent) {
		if (menu.keydown(event)) return;

		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (!can_submit) return;

		pending = true;
		failure = '';

		try {
			await ask(text.trim());
			text = '';
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
			await tick();
			textarea?.focus();
		}
	}
</script>

<form
	onsubmit={submit}
	novalidate
	aria-busy={pending}
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for="{id}-request">{copy.ask_label}</label>
	<div class="relative">
		<MentionMirror
			{text}
			{handles}
			{scroll_top}
			class="px-4 pt-3 pb-2 text-base md:text-sm"
		/>
		<Textarea
			id="{id}-request"
			bind:ref={textarea}
			bind:value={text}
			{...menu.props}
			rows={2}
			placeholder={copy.ask_placeholder}
			aria-describedby="{id}-hint"
			disabled={pending}
			onkeydown={on_keydown}
			onscroll={(event) =>
				(scroll_top = event.currentTarget.scrollTop)
			}
			oninput={() => menu.sync()}
			onkeyup={() => menu.sync()}
			onclick={() => menu.sync()}
			onblur={() => menu.close()}
			class="relative max-h-60 min-h-16 resize-none scrollbar-gutter-stable rounded-none border-0 px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
		/>
		<TriggerMenuList {menu} side="top" label={copy.mention_menu} />
	</div>
	{#if failure}
		<p role="alert" class="px-4 pb-2 text-sm text-destructive">
			{failure}
		</p>
	{/if}
	<div class="flex items-center gap-2 px-2 pb-2">
		<p id="{id}-hint" class="px-2 text-xs text-muted-foreground">
			{copy.ask_hint}
		</p>
		<Button
			type="submit"
			size="icon"
			class="ms-auto size-8 shrink-0 rounded-full"
			disabled={!can_submit}
			aria-label={pending ? copy.asking : copy.ask_send}
		>
			{#if pending}
				<LoaderCircleIcon class="animate-spin" />
			{:else}
				<ArrowUpIcon />
			{/if}
		</Button>
	</div>
</form>
