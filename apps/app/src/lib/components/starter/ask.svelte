<!-- Changing a team by asking (a saved team or a factory's team): the request box, then what the model is doing, its proposal as a diff to apply or discard, or why it failed. -->
<script lang="ts">
	import ThinkingLabel from '#lib/components/creation/thinking-label.svelte';
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import { creation_view } from '#lib/creation/creation.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import { starters_copy } from '#lib/messaging.js';
	import { line_enter, slide_open } from '#lib/motion.js';
	import {
		apply_change,
		ask_change,
		discard_change,
	} from '#lib/remote/team-changes.remote.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import type {
		ChangeTarget,
		StarterChangeState,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import { toast } from 'svelte-sonner';
	import Changes from './changes.svelte';
	import Request from './request.svelte';

	let {
		current,
		members,
		marks,
		teams = [],
		editable,
		target,
		words = {},
	}: {
		/** The starter's latest change by asking, live. */
		current: StarterChangeState;
		members: readonly { name: string }[];
		marks: readonly MemberMark[];
		/** The starter's teams, for each team's colour in a proposal. */
		teams?: readonly { name: string }[];
		editable: boolean;
		/** What the change is to. */
		target: ChangeTarget;
		/** Wording for something other than a starter, such as a factory's team. */
		words?: Partial<
			Record<
				| 'ask'
				| 'applied'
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

	// The newest few lines: this is a status, not the whole transcript.
	const shown_lines = 3;

	const change = $derived(current.change);
	const view = $derived(creation_view(current.events, 'running'));
	const lines = $derived(view.lines.slice(-shown_lines));

	// A proposal that can still be applied takes the box's place.
	const open_proposal = $derived(
		change?.status === 'proposed' && !change.stale,
	);

	const show_request = $derived(
		change?.status !== 'working' && !open_proposal,
	);

	const who_asked = $derived(
		change?.requested_by
			? copy.asked_by(change.requested_by, change.request)
			: copy.asked(change?.request ?? ''),
	);

	const ask = async (request: string) => {
		await ask_change({ target, request });
	};

	const apply = async (change_id: string) => {
		await apply_change(change_id);
		toast.success(copy.applied);
	};

	const discard = async (change_id: string) => {
		await discard_change(change_id);
		toast.success(copy.discarded);
	};

	let text = $state('');
	let pending = $state<'apply' | 'discard' | null>(null);
	let failure = $state('');

	async function decide(
		what: 'apply' | 'discard',
		work: (change_id: string) => Promise<void>,
	) {
		if (!change) return;

		pending = what;
		failure = '';

		try {
			await work(change.id);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = null;
		}
	}
</script>

<section class="grid gap-3" aria-label={copy.ask}>
	<h2 class="text-sm font-medium">{copy.ask}</h2>

	{#if change?.status === 'working'}
		<div
			class="grid gap-3 rounded-xl border bg-card p-4 text-sm"
			aria-busy="true"
			in:slide_open
		>
			<p class="flex items-center gap-2 font-medium">
				<LoaderCircleIcon
					class="size-4 animate-spin motion-reduce:animate-none"
				/>
				{copy.working}
			</p>
			<p class="wrap-anywhere text-muted-foreground">{who_asked}</p>
			<ol
				class="grid gap-1.5 text-muted-foreground"
				aria-live="polite"
			>
				{#each lines as line (line.line)}
					<li class="min-w-0 wrap-anywhere" in:line_enter>
						{#if line.kind === 'thinking'}
							<ThinkingLabel since={line.since} />
						{:else}
							<div class="text-foreground">
								<Markdown text={line.text} live={line.live} />
							</div>
						{/if}
					</li>
				{:else}
					<li>{view.started ? copy.thinking : copy.queued}</li>
				{/each}
			</ol>
		</div>
	{:else if change?.status === 'proposed' && change.stale}
		<Alert.Root>
			<TriangleAlertIcon class="text-warning" />
			<Alert.Title>{copy.proposed}</Alert.Title>
			<Alert.Description class="grid gap-2">
				<p>{copy.stale}</p>
				{#if editable}
					<div class="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="outline"
							onclick={() => (text = change.request)}
						>
							{copy.ask_again}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							disabled={pending !== null}
							onclick={() => decide('discard', discard)}
						>
							{copy.discard}
						</Button>
					</div>
				{/if}
			</Alert.Description>
		</Alert.Root>
	{:else if change?.status === 'proposed'}
		<div
			class="grid gap-4 rounded-xl border bg-card p-4 text-sm"
			aria-label={copy.proposed}
			role="group"
			in:slide_open
		>
			<div class="grid gap-1">
				<h3 class="font-medium">{copy.proposed}</h3>
				<p class="wrap-anywhere text-muted-foreground">{who_asked}</p>
				{#if change.proposal?.summary}
					<p class="wrap-anywhere whitespace-pre-wrap">
						{change.proposal.summary}
					</p>
				{/if}
			</div>
			{#if change.changes.length > 0}
				<Changes
					changes={change.changes}
					{marks}
					teams={change.proposal?.content.teams ?? teams}
				/>
			{:else}
				<p class="text-muted-foreground">{copy.no_changes}</p>
			{/if}
			{#if editable}
				<div class="flex flex-wrap gap-2">
					{#if change.changes.length > 0}
						<Button
							type="button"
							size="sm"
							disabled={pending !== null}
							onclick={() => decide('apply', apply)}
						>
							{#if pending === 'apply'}
								<LoaderCircleIcon class="animate-spin" />
							{/if}
							{pending === 'apply' ? copy.applying : copy.apply}
						</Button>
					{/if}
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={pending !== null}
						onclick={() => decide('discard', discard)}
					>
						{copy.discard}
					</Button>
				</div>
			{/if}
		</div>
	{:else if change?.status === 'failed'}
		<Alert.Root>
			<TriangleAlertIcon class="text-warning" />
			<Alert.Title>{copy.failed}</Alert.Title>
			<Alert.Description class="grid gap-1">
				<p class="wrap-anywhere">{who_asked}</p>
				{#if change.error}
					<p class="wrap-anywhere whitespace-pre-wrap">
						{change.error}
					</p>
				{/if}
				<p>{copy.failed_hint}</p>
			</Alert.Description>
		</Alert.Root>
	{/if}

	{#if failure}
		<p role="alert" class="text-sm text-destructive">{failure}</p>
	{/if}

	{#if !editable}
		<p class="text-sm text-muted-foreground">{copy.read_only}</p>
	{:else if show_request}
		<Request {members} {ask} {words} bind:text />
	{/if}
</section>
