<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { audit_copy } from '#lib/messaging.js';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import ListFilterIcon from '@lucide/svelte/icons/list-filter';
	import type {
		AuditEntity,
		AuditEvent,
		ListOption,
		ListQuery,
	} from '@werkerai/domain';

	let {
		events,
		label,
		empty_text,
		only,
		in_run = false,
		remote,
	}: {
		events: readonly AuditEvent[];
		/** Names the table for screen readers. */
		label: string;
		/** Shown when there are no events. */
		empty_text: string;
		/**
		 * Shows only the events touching one thing, from a row's menu.
		 * Without it a row's menu only copies the event.
		 */
		only?: (
			entity: Pick<AuditEntity, 'type' | 'id' | 'label'>,
		) => void;
		/** One run's events: no run column, and details shown sooner. */
		in_run?: boolean;
		/**
		 * `events` is one page of a log the server searches, filters and
		 * sorts (DataTable's `remote`). Without it the table works on the
		 * events it was given.
		 */
		remote?: {
			query: ListQuery;
			page: number;
			total: number;
			all: number;
			options: Readonly<Record<string, readonly ListOption[]>>;
			onquery: (query: ListQuery) => void;
		};
	} = $props();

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

	// A paged log filters by what is stored: a source and an action's
	// first part, shown as they read in the cells.
	const source_labels = new Map<string, string>(
		Object.entries(audit_copy.sources),
	);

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

	const all_columns: Column<AuditEvent>[] = $derived([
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
			filter_text: (value) => source_labels.get(value) ?? value,
			text: who,
			class: 'hidden sm:table-cell',
		},
		{
			key: 'kind',
			label: audit_copy.kind,
			sort: kind,
			filter: kind,
			filter_text: (value) => group_labels.get(value) ?? value,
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
			// A paged log has too many runs to list; its search finds one.
			filter: remote
				? undefined
				: (event) => run_label(event) || null,
			text: run_label,
			class: 'hidden lg:table-cell',
			cell_class: 'font-mono text-xs text-muted-foreground',
		},
		{
			key: 'details',
			label: audit_copy.details,
			text: details,
			// A run's shell commands are read for their exit code and time.
			class: in_run ? 'hidden md:table-cell' : 'hidden xl:table-cell',
			cell_class: in_run
				? 'max-w-sm truncate font-mono text-xs text-muted-foreground lg:max-w-md'
				: 'max-w-md truncate font-mono text-xs text-muted-foreground 2xl:max-w-lg',
		},
	]);

	// A run's own events all name that run.
	const columns = $derived(
		all_columns.filter((column) => !in_run || column.key !== 'run'),
	);

	const copy_action = (event: AuditEvent): RowAction => ({
		label: audit_copy.copy_details,
		icon: CopyIcon,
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
	});

	const only_actions = (
		event: AuditEvent,
		show: NonNullable<typeof only>,
	): RowAction[] =>
		event.entities.map((entity) => ({
			label: audit_copy.only(`${entity.type} ${entity.label}`),
			icon: ListFilterIcon,
			run: () =>
				show({
					type: entity.type,
					id: entity.id,
					label: entity.label,
				}),
		}));

	const row_actions = (event: AuditEvent): RowAction[] => [
		...(only ? only_actions(event, only) : []),
		copy_action(event),
	];
</script>

<div class="overflow-hidden rounded-xl border bg-card">
	<DataTable
		rows={[...events]}
		{columns}
		key={(event) => event.id}
		{label}
		noun={audit_copy.search_noun}
		{row_actions}
		{remote}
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
					<Empty.Description>{empty_text}</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/snippet}
	</DataTable>
</div>
