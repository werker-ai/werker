<script lang="ts">
	import { failure_message } from '#lib/failure-message.js';
	import {
		start_project_preview,
		stop_project_preview,
		watch_project_preview,
	} from '#lib/remote/projects.remote.js';
	import { page } from '$app/state';
	import PreviewPanel from './preview-panel.svelte';

	let {
		project_id,
		version,
	}: {
		project_id: string;
		/** The version being browsed; undefined is the newest. */
		version: string | undefined;
	} = $props();

	// A worker starts the preview: its progress and its address arrive
	// through this stream, without the page being read again.
	const feed = $derived(
		watch_project_preview({ id: project_id, version }),
	);

	let busy = $state(false);
	let failure = $state<string | null>(null);

	async function ask(work: () => Promise<void>) {
		busy = true;
		failure = null;

		try {
			await work();
		} catch (cause) {
			failure = failure_message(cause);
		} finally {
			busy = false;
		}
	}
</script>

{#if feed.current}
	<PreviewPanel
		view={feed.current}
		own_origin={page.url.origin}
		can_start={page.data.run_permissions?.run_workflow ?? false}
		{busy}
		{failure}
		onstart={() =>
			ask(() => start_project_preview({ id: project_id, version }))
		}
		onstop={(preview_id) =>
			ask(() => stop_project_preview(preview_id))
		}
	/>
{/if}
