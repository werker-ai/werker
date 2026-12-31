<script lang="ts">
	import { parse_time } from '#lib/duration.js';
	import { preview_copy, preview_stage } from '#lib/messaging.js';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import PlayIcon from '@lucide/svelte/icons/play';
	import SquareIcon from '@lucide/svelte/icons/square';
	import {
		preview_is_live,
		preview_link,
		type ProjectPreviewView,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	let {
		view,
		own_origin,
		can_start,
		busy = false,
		failure = null,
		onstart,
		onstop,
	}: {
		/** Whether the version can be previewed here, and its newest preview. */
		view: ProjectPreviewView;
		/** Werker's own origin: an address on it is never shown as a link. */
		own_origin: string;
		/** Whether the viewer's role may start and stop a preview. */
		can_start: boolean;
		/** A start or stop was asked for and has not been answered. */
		busy?: boolean;
		/** Why the last start or stop was refused. */
		failure?: string | null;
		onstart: () => void;
		onstop: (preview_id: string) => void;
	} = $props();

	const preview = $derived(view.preview);
	const live = $derived(!!preview && preview_is_live(preview.status));

	const stage = $derived(
		preview ? preview_stage(preview.status) : null,
	);

	const link = $derived(
		preview?.status === 'running'
			? preview_link(preview.url, own_origin)
			: null,
	);

	const unavailable = $derived(
		view.support.available
			? null
			: preview_copy.unavailable[view.support.reason],
	);

	const stops_at = $derived(
		preview
			? new Date(parse_time(preview.expires_at)).toLocaleTimeString(
					undefined,
					{ timeStyle: 'short' },
				)
			: '',
	);

	/** How it was started: what was assumed, or what the project's file says. */
	const how = $derived.by(() => {
		const plan = preview?.plan;

		if (!plan) return null;

		return plan.assumed ?? preview_copy.how(plan.start, plan.port);
	});
</script>

<section
	aria-label={preview_copy.title}
	class="grid gap-3 rounded-xl border bg-card p-4"
>
	<div class="flex flex-wrap items-start gap-3">
		<div class="grid min-w-0 flex-1 gap-1">
			<h3 class="text-sm font-medium">{preview_copy.title}</h3>
			<p class="text-sm text-muted-foreground">
				{preview_copy.description}
			</p>
		</div>
		{#if live && preview}
			<Button
				variant="outline"
				size="sm"
				disabled={busy || preview.stopping || !can_start}
				onclick={() => onstop(preview.id)}
			>
				<SquareIcon />{preview.stopping
					? preview_copy.stopping
					: preview_copy.stop}
			</Button>
		{:else}
			<Button
				size="sm"
				disabled={busy || !can_start || !!unavailable}
				onclick={onstart}
			>
				<PlayIcon />{preview
					? preview_copy.start_again
					: preview_copy.start}
			</Button>
		{/if}
	</div>

	{#if unavailable}
		<p class="text-sm text-muted-foreground">{unavailable}</p>
	{:else if !can_start}
		<p class="text-sm text-muted-foreground">
			{preview_copy.not_allowed}
		</p>
	{/if}

	<div
		role="status"
		aria-live="polite"
		class="grid gap-2 empty:hidden"
	>
		{#if busy && !live}
			<p class="flex items-center gap-2 text-sm">
				<LoaderCircleIcon class="size-4 animate-spin" />
				{preview_copy.starting}
			</p>
		{:else if preview && stage}
			<p class="flex items-center gap-2 text-sm">
				<LoaderCircleIcon class="size-4 animate-spin" />
				{stage}…
			</p>
		{:else if preview?.status === 'running'}
			{#if link}
				<div class="flex flex-wrap items-center gap-3">
					<Button
						size="sm"
						href={link}
						target="_blank"
						rel="noopener noreferrer"
					>
						<ExternalLinkIcon />{preview_copy.open}
					</Button>
					<span class="text-xs text-muted-foreground">
						{preview_copy.opens_in_new_tab}
					</span>
				</div>
				<p
					class="font-mono text-xs wrap-anywhere text-muted-foreground"
				>
					{link}
				</p>
			{:else}
				<p class="text-sm text-destructive">
					{preview_copy.unsafe_address}
				</p>
			{/if}
			<p class="text-xs text-muted-foreground">
				{preview_copy.stops_at(stops_at)}
				{preview_copy.untrusted}
			</p>
		{:else if
			preview?.status === 'stopped' || preview?.status === 'expired'
		}
			<p class="text-sm text-muted-foreground">
				{preview_copy.ended[preview.status]}
			</p>
		{/if}
	</div>

	{#if preview?.status === 'failed'}
		<Alert.Root variant="destructive">
			<Alert.Title>{preview_copy.failed}</Alert.Title>
			<Alert.Description>{preview.error}</Alert.Description>
		</Alert.Root>
		{#if preview.output?.trim()}
			<div class="grid gap-1">
				<p class="text-xs text-muted-foreground">
					{preview_copy.output}
				</p>
				<pre
					class="max-h-64 overflow-auto rounded-md border bg-muted p-3 font-mono text-xs whitespace-pre-wrap"
					>{preview.output.trim()}</pre>
			</div>
		{/if}
	{/if}

	{#if how && (live || preview?.status === 'failed')}
		<p class="text-xs wrap-anywhere text-muted-foreground">{how}</p>
	{/if}

	{#if failure}
		<p role="alert" class="text-sm text-destructive">{failure}</p>
	{/if}
</section>
