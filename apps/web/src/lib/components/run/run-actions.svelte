<script lang="ts">
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import {
		can_rerun_run,
		can_stop_run,
		run_edit_href,
		type RunPermissions,
	} from '#lib/run-actions.js';
	import { cancel_run, rerun_run } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SquareIcon from '@lucide/svelte/icons/square';
	import type { RunSummary } from '@werkerai/domain';

	let {
		run,
		permissions,
		onstopped,
	}: {
		run: RunSummary;
		permissions: RunPermissions;
		onstopped: () => void;
	} = $props();

	let pending = $state<'stop' | 'rerun' | null>(null);
	let failure = $state('');
	let confirming = $state<RowAction | undefined>();
	const edit_href = $derived(run_edit_href(run));

	async function perform(action: 'stop' | 'rerun') {
		pending = action;
		failure = '';

		try {
			if (action === 'stop') {
				await cancel_run(run.id);
				onstopped();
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
</script>

<div class="flex flex-wrap items-center gap-2">
	{#if edit_href}
		<Button
			variant="outline"
			size="sm"
			href={edit_href}
			title={runs_copy.edit_note}
		>
			<PencilIcon />{run.workflow_id
				? runs_copy.edit_workflow
				: runs_copy.edit_agent}
		</Button>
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
	{#if failure}
		<Alert.Root variant="destructive" class="basis-full"
			><Alert.Description>{failure}</Alert.Description></Alert.Root
		>
	{/if}
</div>
<ConfirmAction bind:confirming />
