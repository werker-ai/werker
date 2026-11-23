<script lang="ts">
	import { get_audit } from '#lib/admin.remote.js';
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { audit_copy } from '#lib/messaging.js';
	import type { AuditEntity, AuditEvent } from '@werkerai/domain';

	// The newest events; the table searches, sorts and filters these.
	const most = 200;

	// Set from a row's menu: only events touching that thing, from the
	// whole log, not only the newest.
	let about = $state<Pick<
		AuditEntity,
		'type' | 'id' | 'label'
	> | null>(null);

	const audit = $derived(
		await get_audit({
			limit: most,
			entity_type: about?.type,
			entity_id: about?.id,
		}),
	);

	const group_labels = new Map<string, string>(
		Object.entries(audit_copy.groups),
	);

	/** What kind of thing an event is about, from its action's first part. */
	const kind = (event: AuditEvent) => {
		const group = event.action.split('.')[0] ?? '';

		return group_labels.get(group) ?? group;
	};

	const when = (at: string) =>
		new Date(at).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'medium',
		});

	const who = (event: AuditEvent) =>
		event.actor_label ?? audit_copy.sources[event.source];

	/** An event's facts as `name: value`, without empty ones. */
	const details = (event: AuditEvent) =>
		Object.entries(event.data)
			.filter(([, value]) => value !== null && value !== '')
			.map(
				([name, value]) => `${name.replaceAll('_', ' ')}: ${value}`,
			)
			.join(' · ');

	/** The run an event belongs to, when it has one. */
	const run_label = (event: AuditEvent) =>
		event.entities.find((entity) => entity.type === 'run')?.label ??
		'';

	const columns: Column<AuditEvent>[] = [
		{
			key: 'when',
			label: audit_copy.when,
			sort: (event) => Date.parse(event.at),
			text: (event) => when(event.at),
			cell_class:
				'whitespace-nowrap text-muted-foreground tabular-nums',
		},
		{
			key: 'who',
			label: audit_copy.who,
			sort: who,
			filter: who,
			text: who,
			class: 'hidden sm:table-cell',
		},
		{
			key: 'kind',
			label: audit_copy.kind,
			sort: kind,
			filter: kind,
			text: kind,
			class: 'hidden md:table-cell',
			cell_class: 'font-medium',
		},
		{
			key: 'what',
			label: audit_copy.what,
			// Searched as text; the cell adds a badge for a warning.
			sort: (event) => event.message,
		},
		{
			key: 'run',
			label: audit_copy.run,
			sort: run_label,
			filter: (event) => run_label(event) || null,
			text: run_label,
			class: 'hidden lg:table-cell',
			cell_class: 'font-mono text-xs text-muted-foreground',
		},
		{
			key: 'details',
			label: audit_copy.details,
			text: details,
			class: 'hidden xl:table-cell',
			cell_class:
				'max-w-md truncate font-mono text-xs text-muted-foreground 2xl:max-w-lg',
		},
	];

	const row_actions = (event: AuditEvent): RowAction[] => [
		...event.entities.map((entity) => ({
			label: audit_copy.only(`${entity.type} ${entity.label}`),
			run: () => {
				about = {
					type: entity.type,
					id: entity.id,
					label: entity.label,
				};
			},
		})),
		{
			label: audit_copy.copy_details,
			run: () =>
				navigator.clipboard.writeText(
					JSON.stringify(
						{
							at: event.at,
							action: event.action,
							who: who(event),
							message: event.message,
							data: event.data,
							entities: event.entities,
						},
						null,
						2,
					),
				),
		},
	];
</script>

{#snippet table(events: readonly AuditEvent[], label: string)}
	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...events]}
			{columns}
			key={(event) => event.id}
			{label}
			noun={audit_copy.search_noun}
			{row_actions}
		>
			{#snippet cell(event, column)}
				{#if column === 'what'}
					<span class="flex flex-wrap items-center gap-2">
						{#if event.level !== 'info'}
							<Badge variant="destructive">{event.level}</Badge>
						{/if}
						{event.message}
					</span>
				{/if}
			{/snippet}
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>
							{about ? audit_copy.empty_filtered : audit_copy.empty}
						</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
{/snippet}

<div class="grid gap-4">
	<p class="max-w-2xl text-sm text-muted-foreground">
		{audit_copy.description}
	</p>

	{#if about}
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<Badge variant="secondary">
				{audit_copy.about(`${about.type} ${about.label}`)}
			</Badge>
			<Button
				variant="ghost"
				size="sm"
				onclick={() => (about = null)}
			>
				{audit_copy.clear}
			</Button>
		</div>
	{/if}

	{@render table(audit.events, audit_copy.table_label)}

	{#if audit.instance_events.length}
		<div class="grid gap-2">
			<h3 class="text-sm font-medium">{audit_copy.instance_title}</h3>
			<p class="text-sm text-muted-foreground">
				{audit_copy.instance_description}
			</p>
			{@render table(
				audit.instance_events,
				audit_copy.instance_table_label,
			)}
		</div>
	{/if}
</div>
