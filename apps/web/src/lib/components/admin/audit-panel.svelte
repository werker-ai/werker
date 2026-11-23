<script lang="ts">
	import { get_audit } from '#lib/admin.remote.js';
	import AuditPages from '#lib/components/audit/audit-pages.svelte';
	import AuditTable from '#lib/components/audit/audit-table.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { audit_copy } from '#lib/messaging.js';
	import type { AuditEntity } from '@werkerai/domain';

	// Set from a row's menu: only events touching that thing, from the
	// whole log, not only the newest.
	let about = $state<Pick<
		AuditEntity,
		'type' | 'id' | 'label'
	> | null>(null);

	// The instance's events come with the tenant's first page: the same
	// arguments as AuditPages' first query, so it is fetched once.
	const instance_events = $derived(
		about
			? []
			: (
					await get_audit({
						limit: 200,
						entity_type: undefined,
						entity_id: undefined,
					})
				).instance_events,
	);

	const show = (entity: typeof about) => {
		about = entity;
	};
</script>

<div class="grid gap-4">
	<p class="max-w-2xl text-sm text-muted-foreground">
		{audit_copy.description}
	</p>

	{#if about}
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<Badge variant="secondary">
				{audit_copy.about(`${about.type} ${about.label}`)}
			</Badge>
			<Button variant="ghost" size="sm" onclick={() => show(null)}>
				{audit_copy.clear}
			</Button>
		</div>
	{/if}

	<!-- A new filter starts again from its newest page. -->
	{#key `${about?.type}:${about?.id}`}
		<AuditPages
			entity={about}
			label={audit_copy.table_label}
			empty_text={about
				? audit_copy.empty_filtered
				: audit_copy.empty}
			only={show}
		/>
	{/key}

	{#if instance_events.length}
		<div class="grid gap-2">
			<h3 class="text-sm font-medium">{audit_copy.instance_title}</h3>
			<p class="text-sm text-muted-foreground">
				{audit_copy.instance_description}
			</p>
			<AuditTable
				events={instance_events}
				label={audit_copy.instance_table_label}
				empty_text={audit_copy.empty}
				only={show}
			/>
		</div>
	{/if}
</div>
