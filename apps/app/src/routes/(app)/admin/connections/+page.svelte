<script lang="ts">
	import ConnectionsPanel from '#lib/components/admin/connections/panel.svelte';
	import { admin_copy } from '#lib/messaging.js';
	import { get_connections } from '#lib/remote/admin.remote.js';
	import { get_capabilities } from '#lib/remote/runs.remote.js';
	import { Badge } from '@werkerai/ui/badge';
	import * as Card from '@werkerai/ui/card';

	// One await for both, so neither waits for the other.
	const [connections, tools] = $derived(
		await Promise.all([get_connections(), get_capabilities()]),
	);
</script>

<div class="grid gap-4">
	<ConnectionsPanel {connections} />
	<Card.Root class="gap-3">
		<Card.Header>
			<Card.Title>{admin_copy.tools}</Card.Title>
			<Card.Description>
				{admin_copy.tools_description}
			</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-wrap gap-1.5">
			{#each tools as tool (tool)}
				<Badge variant="secondary" class="font-mono">
					{tool}
				</Badge>
			{:else}
				<span class="text-sm text-muted-foreground">
					{admin_copy.no_tools}
				</span>
			{/each}
		</Card.Content>
	</Card.Root>
</div>
