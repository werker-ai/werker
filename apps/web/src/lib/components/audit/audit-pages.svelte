<script lang="ts">
	import { get_audit } from '#lib/admin.remote.js';
	import AuditTable from '#lib/components/audit/audit-table.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { audit_copy } from '#lib/messaging.js';
	import type { AuditEntity, AuditEvent } from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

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

	// Events per page; the table searches, sorts and filters what is
	// loaded. The parent keys this component on `entity`, so pages loaded
	// for one filter never mix with another's.
	const most = 200;

	const filter = $derived({
		limit: most,
		entity_type: entity?.type,
		entity_id: entity?.id,
	});

	const first = $derived(await get_audit(filter));

	// Pages loaded with "Show older", oldest last.
	let older = $state<AuditEvent[][]>([]);
	let loading = $state(false);

	const events = $derived([...first.events, ...older.flat()]);

	// A short page means the log has nothing older.
	const has_older = $derived(
		(older.at(-1) ?? first.events).length === most,
	);

	async function show_older() {
		const last = events.at(-1);

		if (!last || loading) return;
		loading = true;

		try {
			const page = await get_audit({ ...filter, before: last.id });

			older = [...older, page.events];
		} catch (failure) {
			toast.error(failure_message(failure));
		} finally {
			loading = false;
		}
	}
</script>

<div class="grid gap-3">
	<AuditTable {events} {label} {empty_text} {only} {in_run} />

	{#if has_older}
		<div class="flex flex-wrap items-center gap-3">
			<Button
				variant="outline"
				size="sm"
				disabled={loading}
				onclick={show_older}
			>
				{loading ? audit_copy.loading_older : audit_copy.show_older}
			</Button>
			<span class="text-sm text-muted-foreground">
				{audit_copy.loaded(events.length)}
			</span>
		</div>
	{/if}
</div>
