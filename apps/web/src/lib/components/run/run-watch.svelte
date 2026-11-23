<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import { run_notices, run_title } from '#lib/run-feed.js';
	import { watch_runs } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { RunSummary } from '@werkerai/domain';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	// Tells the user when a run finishes, fails or stops to ask them
	// something while they are on another page. Renders nothing. It
	// reads the same stream as the sidebar and the runs pages, so it
	// opens no connection of its own.
	function announce(
		before: readonly RunSummary[] | undefined,
		after: readonly RunSummary[],
	) {
		for (const { kind, run } of run_notices(before, after)) {
			const href = `/runs/${run.id}`;

			// The run's own page, or its creation page, already shows what
			// happened.
			if (
				page.url.pathname === href ||
				page.url.pathname === `/new/${run.id}`
			)
				continue;

			const options = {
				id: `run-${run.id}`,
				description: run_title(run),
				action: {
					label: runs_copy.open,
					onClick: () => void goto(href),
				},
			};

			if (kind === 'done') {
				toast.success(runs_copy.notice.done, options);
			} else if (kind === 'failed') {
				toast.error(runs_copy.notice.failed, options);
			} else {
				toast.warning(runs_copy.notice.needs_input, {
					...options,
					// It waits for the user, so it stays until dismissed.
					duration: Number.POSITIVE_INFINITY,
				});
			}
		}
	}

	onMount(() => {
		const lists = watch_runs()[Symbol.asyncIterator]();
		let mounted = true;
		void (async () => {
			let seen: readonly RunSummary[] | undefined;

			try {
				for (;;) {
					const next = await lists.next();

					if (next.done || !mounted) return;
					announce(seen, next.value.runs);
					seen = next.value.runs;
				}
			} catch {
				// The stream failed for good (signed out, or no access).
				// The pages that show runs report that; nothing to announce.
			}
		})();

		return () => {
			mounted = false;
			void lists.return?.(undefined);
		};
	});
</script>
