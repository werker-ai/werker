<script lang="ts">
	import AuditPages from '#lib/components/audit/audit-pages.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { audit_copy } from '#lib/messaging.js';

	let { run_id }: { run_id: string } = $props();

	// Loaded only when asked for: most visits to a run do not need it.
	let open = $state(false);

	// The page of events shown, to read again while the run goes on.
	let pages = $state<ReturnType<typeof AuditPages>>();
</script>

<section class="grid min-w-0 gap-3" aria-labelledby="run-audit">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="grid gap-1">
			<h2 id="run-audit" class="text-sm font-medium">
				{audit_copy.run_title}
			</h2>
			<p class="text-sm text-muted-foreground">
				{audit_copy.run_description}
			</p>
		</div>
		<div class="flex items-center gap-2">
			{#if open}
				<Button
					variant="ghost"
					size="sm"
					onclick={() => pages?.refresh()}
				>
					{audit_copy.run_refresh}
				</Button>
			{/if}
			<Button
				variant="outline"
				size="sm"
				aria-expanded={open}
				onclick={() => (open = !open)}
			>
				{open ? audit_copy.run_hide : audit_copy.run_show}
			</Button>
		</div>
	</div>
	{#if open}
		<AuditPages
			bind:this={pages}
			entity={{ type: 'run', id: run_id }}
			label={audit_copy.run_table_label}
			empty_text={audit_copy.run_empty}
			in_run
		/>
	{/if}
</section>
