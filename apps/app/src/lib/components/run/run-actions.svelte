<script lang="ts">
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import Hint from '#lib/components/hint.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import {
		can_archive_run,
		can_rerun_run,
		can_stop_run,
		run_edit_href,
		type RunPermissions,
	} from '#lib/run/actions.js';
	import {
		archive_runs,
		cancel_run,
		rerun_run,
		restore_run,
	} from '#lib/remote/runs.remote.js';
	import { goto, invalidate } from '$app/navigation';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import ArchiveRestoreIcon from '@lucide/svelte/icons/archive-restore';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SquareIcon from '@lucide/svelte/icons/square';
	import type { RunSummary } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	let {
		run,
		permissions,
		archived = false,
		onstopped,
	}: {
		run: RunSummary;
		permissions: RunPermissions;
		/** The run is archived: it offers Restore in place of Archive. */
		archived?: boolean;
		onstopped: () => void;
	} = $props();

	type Action = 'stop' | 'rerun' | 'archive' | 'restore';

	let pending = $state<Action | null>(null);
	let failure = $state('');
	let confirming = $state<RowAction | undefined>();
	const edit_href = $derived(run_edit_href(run));

	async function perform(action: Action) {
		pending = action;
		failure = '';

		try {
			if (action === 'stop') {
				await cancel_run(run.id);
				onstopped();
				await invalidate(`/runs/${run.id}`);
			} else if (action === 'archive') {
				await archive_runs([run.id]);
				// An archived run is no longer in the list it was opened from.
				await goto('/runs');
			} else if (action === 'restore') {
				await restore_run(run.id);
				await invalidate(`/runs/${run.id}`);
			} else {
				await goto(`/runs/${await rerun_run(run.id)}`);
			}
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = null;
		}
	}

	function confirm_stop() {
		confirming = {
			label: runs_copy.stop,
			destructive: true,
			confirm: {
				title: runs_copy.stop,
				description: runs_copy.stop_description,
				action: runs_copy.stop,
			},
			run: () => perform('stop'),
		};
	}

	function confirm_archive() {
		confirming = {
			label: runs_copy.archive,
			confirm: {
				title: runs_copy.archive,
				description: runs_copy.archive_description,
				action: runs_copy.archive,
			},
			run: () => perform('archive'),
		};
	}
</script>

<div class="flex flex-wrap items-center gap-2">
	{#if edit_href}
		<Hint text={runs_copy.edit_note}>
			{#snippet child(props)}
				<Button
					variant="outline"
					size="sm"
					href={edit_href}
					{...props}
				>
					<PencilIcon />{run.workflow_id
						? runs_copy.edit_workflow
						: runs_copy.edit_agent}
				</Button>
			{/snippet}
		</Hint>
	{/if}
	{#if can_rerun_run(run, permissions)}
		<Button
			variant="outline"
			size="sm"
			disabled={pending !== null}
			onclick={() => perform('rerun')}
		>
			<RotateCwIcon />{pending === 'rerun'
				? runs_copy.rerunning
				: runs_copy.run_again}
		</Button>
	{/if}
	{#if permissions.stop && can_stop_run(run.status)}
		<Button
			variant="outline"
			size="sm"
			disabled={pending !== null}
			onclick={confirm_stop}
		>
			<SquareIcon />{pending === 'stop'
				? runs_copy.stopping
				: runs_copy.stop}
		</Button>
	{/if}
	{#if permissions.archive && archived}
		<Button
			variant="outline"
			size="sm"
			disabled={pending !== null}
			onclick={() => perform('restore')}
		>
			<ArchiveRestoreIcon />{pending === 'restore'
				? runs_copy.restoring
				: runs_copy.restore}
		</Button>
	{:else if permissions.archive && can_archive_run(run.status)}
		<Button
			variant="outline"
			size="sm"
			disabled={pending !== null}
			onclick={confirm_archive}
		>
			<ArchiveIcon />{pending === 'archive'
				? runs_copy.archiving
				: runs_copy.archive}
		</Button>
	{/if}
	{#if failure}
		<Alert.Root variant="destructive" class="basis-full">
			<Alert.Description>{failure}</Alert.Description>
		</Alert.Root>
	{/if}
</div>
<ConfirmAction bind:confirming />
