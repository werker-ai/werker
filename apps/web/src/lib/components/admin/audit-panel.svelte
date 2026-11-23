<script lang="ts">
	import { get_audit } from '#lib/admin.remote.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { audit_copy } from '#lib/messaging.js';
	import {
		audit_groups,
		type AuditEntity,
		type AuditEvent,
	} from '@werkerai/domain';

	const page_size = 50;
	const most = 200;

	let group = $state('all');
	let limit = $state(page_size);

	// Set by choosing a thing an event touched: only its events show.
	let about = $state<Pick<
		AuditEntity,
		'type' | 'id' | 'label'
	> | null>(null);

	const audit = $derived(
		await get_audit({
			limit,
			group: group === 'all' ? undefined : group,
			entity_type: about?.type,
			entity_id: about?.id,
		}),
	);

	const group_labels = new Map<string, string>(
		Object.entries(audit_copy.groups),
	);

	const group_label = (name: string) =>
		group_labels.get(name) ?? name;

	const when = (at: string) =>
		new Date(at).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'medium',
		});

	const who = (event: AuditEvent) =>
		event.actor_label ?? audit_copy.sources[event.source];

	/** An event's facts as `name value` pairs, without empty ones. */
	const facts = (event: AuditEvent) =>
		Object.entries(event.data)
			.filter(([, value]) => value !== null && value !== '')
			.map(
				([name, value]) => `${name.replaceAll('_', ' ')}: ${value}`,
			);

	function show(entity: AuditEntity) {
		about = { type: entity.type, id: entity.id, label: entity.label };
		limit = page_size;
	}
</script>

{#snippet rows(events: readonly AuditEvent[])}
	<Table.Root aria-label={audit_copy.table_label}>
		<Table.Header>
			<Table.Row>
				<Table.Head>{audit_copy.when}</Table.Head>
				<Table.Head>{audit_copy.who}</Table.Head>
				<Table.Head>{audit_copy.what}</Table.Head>
				<Table.Head class="hidden md:table-cell">
					{audit_copy.touched}
				</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each events as event (event.id)}
				<Table.Row>
					<Table.Cell
						class="align-top text-xs whitespace-nowrap text-muted-foreground tabular-nums"
					>
						{when(event.at)}
					</Table.Cell>
					<Table.Cell class="align-top text-sm"
						>{who(event)}</Table.Cell
					>
					<Table.Cell class="align-top whitespace-normal">
						<p class="text-sm">
							{#if event.level !== 'info'}
								<Badge variant="destructive" class="me-1">
									{event.level}
								</Badge>
							{/if}
							{event.message}
						</p>
						<p
							class="font-mono text-xs break-all text-muted-foreground"
						>
							{event.action}{#each facts(event) as fact (fact)}
								· {fact}
							{/each}
						</p>
					</Table.Cell>
					<Table.Cell class="hidden align-top md:table-cell">
						<div class="flex flex-wrap gap-1">
							{#each event.entities as entity (entity.type + entity.id)}
								<Button
									variant="outline"
									size="sm"
									class="h-6 px-2 text-xs"
									onclick={() => show(entity)}
								>
									{entity.type}: {entity.label}
								</Button>
							{/each}
						</div>
					</Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
{/snippet}

<div class="grid gap-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="max-w-2xl text-sm text-muted-foreground">
			{audit_copy.description}
		</p>
		<Select.Root
			type="single"
			bind:value={group}
			onValueChange={() => (limit = page_size)}
		>
			<Select.Trigger class="w-48" aria-label={audit_copy.group}>
				{group === 'all' ? audit_copy.all : group_label(group)}
			</Select.Trigger>
			<Select.Content>
				<Select.Item value="all" label={audit_copy.all} />
				{#each audit_groups as name (name)}
					<Select.Item value={name} label={group_label(name)} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>

	{#if about}
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<Badge variant="secondary">
				{audit_copy.about(`${about.type} ${about.label}`)}
			</Badge>
			<Button
				variant="ghost"
				size="sm"
				onclick={() => {
					about = null;
					limit = page_size;
				}}
			>
				{audit_copy.clear}
			</Button>
		</div>
	{/if}

	{#if audit.instance_events.length && (group === 'all' || group === 'instance')}
		<Card.Root>
			<Card.Header>
				<Card.Title>{audit_copy.instance_title}</Card.Title>
				<Card.Description>
					{audit_copy.instance_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				{@render rows(audit.instance_events)}
			</Card.Content>
		</Card.Root>
	{/if}

	<Card.Root>
		<Card.Content>
			{#if audit.events.length}
				{@render rows(audit.events)}
				{#if audit.events.length >= limit && limit < most}
					<div class="mt-4 flex justify-center">
						<Button
							variant="outline"
							size="sm"
							onclick={() =>
								(limit = Math.min(limit + page_size, most))}
						>
							{audit_copy.more}
						</Button>
					</div>
				{/if}
			{:else}
				<Empty.Root>
					<Empty.Header>
						<Empty.Title>
							{group === 'all' && !about
								? audit_copy.empty
								: audit_copy.empty_filtered}
						</Empty.Title>
					</Empty.Header>
				</Empty.Root>
			{/if}
		</Card.Content>
	</Card.Root>
</div>
