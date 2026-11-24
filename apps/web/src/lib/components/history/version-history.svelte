<script lang="ts">
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { parse_time } from '#lib/duration.js';
	import { history_copy as copy } from '#lib/messaging.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import type { HistoryEntry } from '@werkerai/domain';
	import VersionChanges from './version-changes.svelte';

	/**
	 * A definition's versions, newest first: who made each, when and
	 * why, what it changed, and a way back to any but the current one.
	 */
	let {
		entries,
		can_restore,
		restore,
	}: {
		entries: readonly HistoryEntry[];
		can_restore: boolean;
		/** Sets the definition back to this version. */
		restore: (version: number) => Promise<void>;
	} = $props();

	/** The version being asked about, while the dialog is open. */
	let confirming = $state<number>();
	let restoring = $state(false);
	let failure = $state('');

	async function confirmed(version: number) {
		restoring = true;
		failure = '';

		try {
			await restore(version);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			restoring = false;
		}
	}

	const who = (entry: HistoryEntry) =>
		entry.actor_label ?? copy.sources[entry.source];

	const when = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

{#if failure}
	<Alert.Root variant="destructive" class="mb-3">
		<Alert.Description>{failure}</Alert.Description>
	</Alert.Root>
{/if}

{#if entries.length === 0}
	<p class="text-sm text-muted-foreground">{copy.empty}</p>
{:else}
	<ol class="divide-y" aria-label={copy.list_label}>
		{#each entries as entry (entry.version)}
			<li class="grid min-w-0 gap-1.5 py-4">
				<div class="flex items-center gap-2">
					<h3 class="text-sm font-medium">
						{copy.version(entry.version)}
					</h3>
					{#if entry.current}
						<Badge variant="secondary">{copy.current}</Badge>
					{:else if can_restore}
						<Button
							variant="outline"
							size="sm"
							class="ms-auto"
							disabled={restoring}
							aria-label={copy.restore_label(entry.version)}
							onclick={() => (confirming = entry.version)}
						>
							{copy.restore}
						</Button>
					{/if}
				</div>
				<p class="text-xs text-muted-foreground">
					{who(entry)} · {when(entry.created_at)}
				</p>
				{#if entry.reason}
					<p class="text-sm">{entry.reason}</p>
				{/if}
				{#if entry.changes.length === 0}
					<p class="text-xs text-muted-foreground">{copy.first}</p>
				{:else}
					<!-- The latest change is what most visits are for. -->
					<Collapsible.Root open={entry.current}>
						<Collapsible.Trigger
							class="group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
						>
							<ChevronRightIcon
								class="size-3.5 transition-transform group-data-[state=open]:rotate-90"
							/>
							{copy.changes(entry.changes.length)}
						</Collapsible.Trigger>
						<Collapsible.Content class="pt-2">
							<VersionChanges changes={entry.changes} />
						</Collapsible.Content>
					</Collapsible.Root>
				{/if}
			</li>
		{/each}
	</ol>
{/if}

<AlertDialog.Root
	bind:open={
		() => confirming !== undefined,
		(open) => {
			if (!open) confirming = undefined;
		}
	}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{copy.restore_title(confirming ?? 0)}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{copy.restore_description}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{copy.cancel}</AlertDialog.Cancel>
			<AlertDialog.Action
				onclick={() => {
					if (confirming !== undefined) void confirmed(confirming);
					confirming = undefined;
				}}
			>
				{copy.restore_action}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
