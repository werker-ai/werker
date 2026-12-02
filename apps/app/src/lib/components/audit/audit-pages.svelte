<script lang="ts">
	import { get_audit_page } from '#lib/remote/admin.remote.js';
	import AuditTable from '#lib/components/audit/audit-table.svelte';
	import {
		first_page,
		type AuditEntity,
		type ListQuery,
	} from '@werkerai/domain';

	let {
		entity,
		label,
		empty_text,
		only,
		in_run = false,
	}: {
		/** Only the events touching this thing; all of them without it. */
		entity?: Pick<AuditEntity, 'type' | 'id'> | null;
		label: string;
		empty_text: string;
		only?: (
			entity: Pick<AuditEntity, 'type' | 'id' | 'label'>,
		) => void;
		in_run?: boolean;
	} = $props();

	// One page at a time: the database searches, filters and sorts, so
	// a search finds an event on any page. The parent keys this
	// component on `entity`, so each filter starts on its first page.
	let list = $state<ListQuery>(first_page);

	const asked = $derived({
		entity_type: entity?.type,
		entity_id: entity?.id,
		list,
	});

	const events = $derived(await get_audit_page(asked));

	/** Reads the page shown again, as a run's events while it runs. */
	export const refresh = () => get_audit_page(asked).refresh();
</script>

<AuditTable
	events={events.rows}
	{label}
	{empty_text}
	{only}
	{in_run}
	remote={{
		query: list,
		page: events.page,
		total: events.total,
		all: events.all,
		options: events.options,
		onquery: (next) => (list = next),
	}}
/>
