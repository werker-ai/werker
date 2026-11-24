<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { creation_view } from '#lib/creation.js';
	import {
		factories_copy,
		factory_team_copy,
	} from '#lib/messaging.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import type { FactoryTeamSetup, RunEvent } from '@werkerai/domain';

	let {
		setup,
		events = [],
		members,
		show_team = true,
		can_retry = false,
		retry,
	}: {
		/** The factory's latest team setup; null when it never had one. */
		setup: FactoryTeamSetup | null;
		/** What the setup's generator has said so far, while it works. */
		events?: readonly RunEvent[];
		members: readonly {
			id: string;
			name: string;
			role: 'lead' | 'member';
			responsibilities: string;
		}[];
		/** Whether a finished setup still shows who is on the team. */
		show_team?: boolean;
		can_retry?: boolean;
		/** Queues the setup again after it failed. */
		retry: () => Promise<void>;
	} = $props();

	// The newest few lines: this is a status, not the whole transcript.
	const shown_lines = 3;

	const view = $derived(creation_view(events, 'running'));
	const lines = $derived(view.lines.slice(-shown_lines));
	let pending = $state(false);
	let failure = $state('');

	async function try_again() {
		pending = true;
		failure = '';

		try {
			await retry();
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

{#if setup?.status === 'working'}
	<section
		class="grid gap-3 rounded-xl border bg-card p-4 text-sm"
		aria-label={factory_team_copy.working}
		aria-busy="true"
	>
		<h2 class="flex items-center gap-2 font-medium">
			<LoaderCircleIcon
				class="size-4 animate-spin motion-reduce:animate-none"
			/>
			{factory_team_copy.working}
		</h2>
		<ol class="grid gap-1.5 text-muted-foreground" aria-live="polite">
			{#each lines as line (line.line)}
				<li
					class={[
						'min-w-0 wrap-anywhere whitespace-pre-wrap',
						line.kind === 'thinking'
							? 'line-clamp-2'
							: 'text-foreground',
					]}
				>
					{line.text || factory_team_copy.thinking}
				</li>
			{:else}
				<li>
					{view.started
						? factory_team_copy.thinking
						: factory_team_copy.queued}
				</li>
			{/each}
		</ol>
		<p class="text-xs text-muted-foreground">
			{factory_team_copy.working_hint}
		</p>
	</section>
{:else if setup?.status === 'failed'}
	<Alert.Root>
		<TriangleAlertIcon class="text-warning" />
		<Alert.Title>{factory_team_copy.failed}</Alert.Title>
		<Alert.Description class="grid gap-2">
			{#if setup.error}
				<p class="wrap-anywhere whitespace-pre-wrap">{setup.error}</p>
			{/if}
			<p>{factory_team_copy.failed_hint}</p>
			{#if can_retry}
				<div>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={pending}
						onclick={try_again}
					>
						{#if pending}<LoaderCircleIcon
								class="animate-spin"
							/>{/if}
						{pending
							? factory_team_copy.retrying
							: factory_team_copy.retry}
					</Button>
				</div>
			{/if}
			{#if failure}
				<p role="alert" class="text-destructive">{failure}</p>
			{/if}
		</Alert.Description>
	</Alert.Root>
{:else if setup?.status === 'done' && show_team}
	<section
		class="grid gap-3 rounded-xl border bg-card p-4 text-sm"
		aria-label={factory_team_copy.done}
	>
		<div class="grid gap-0.5">
			<h2 class="font-medium">{factory_team_copy.done}</h2>
			<p class="text-xs text-muted-foreground">
				{factory_team_copy.done_hint}
			</p>
		</div>
		<ul class="grid gap-2">
			{#each members as member (member.id)}
				<li class="grid min-w-0 gap-0.5">
					<span class="flex items-center gap-2">
						<span class="min-w-0 truncate font-medium">
							{member.name}
						</span>
						{#if member.role === 'lead'}
							<Badge variant="secondary" class="shrink-0">
								{factories_copy.lead}
							</Badge>
						{/if}
					</span>
					<span class="line-clamp-2 text-muted-foreground">
						{member.responsibilities}
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}
