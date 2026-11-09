<script lang="ts">
	import {
		get_connections,
		get_members,
		get_permission_matrix,
	} from '#lib/admin.remote.js';
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { admin_copy, product } from '#lib/messaging.js';
	import { get_capabilities } from '#lib/runs.remote.js';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import ShieldIcon from '@lucide/svelte/icons/shield';
	import UsersIcon from '@lucide/svelte/icons/users';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type {
		ConnectionSummary,
		TenantMember,
	} from '@werkerai/domain';

	let { data } = $props();

	// One await for all four, so none waits for another.
	const [permissions, members, connections, tools] = $derived(
		await Promise.all([
			get_permission_matrix(),
			get_members(),
			get_connections(),
			get_capabilities(),
		]),
	);

	let tab = $state('members');

	const date = (value: string) =>
		new Date(value).toLocaleDateString(undefined, {
			dateStyle: 'medium',
		});

	const stats = $derived([
		{
			key: 'members',
			label: admin_copy.members,
			value: members.length,
			icon: UsersIcon,
		},
		{
			key: 'connections',
			label: admin_copy.connections,
			value: connections.length,
			icon: PlugIcon,
		},
		{
			key: 'connections',
			label: admin_copy.tools,
			value: tools.length,
			icon: WrenchIcon,
		},
	]);

	const member_columns: Column<TenantMember>[] = [
		{
			key: 'email',
			label: admin_copy.email,
			text: (member) => member.email,
			sort: (member) => member.email,
		},
		{
			key: 'role',
			label: admin_copy.role,
			sort: (member) => member.role,
			filter: (member) => member.role,
		},
		{
			key: 'joined',
			label: admin_copy.joined,
			sort: (member) => Date.parse(member.joined_at),
			text: (member) => date(member.joined_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];
	const member_actions = (member: TenantMember): RowAction[] => [
		{
			label: admin_copy.copy_email,
			run: () => navigator.clipboard.writeText(member.email),
		},
	];

	const connection_columns: Column<ConnectionSummary>[] = [
		{
			key: 'provider',
			label: admin_copy.provider,
			text: (connection) => connection.adapter,
			sort: (connection) => connection.adapter,
			filter: (connection) => connection.adapter,
			cell_class: 'font-medium',
		},
		{
			key: 'base_url',
			label: admin_copy.base_url,
			text: (connection) => connection.base_url ?? '—',
			class: 'hidden md:table-cell',
			cell_class: 'font-mono text-xs text-muted-foreground',
		},
		{ key: 'tools', label: admin_copy.tools },
		{
			key: 'added',
			label: admin_copy.added,
			sort: (connection) => Date.parse(connection.created_at),
			text: (connection) => date(connection.created_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];
	const connection_actions = (
		connection: ConnectionSummary,
	): RowAction[] => [
		{
			label: admin_copy.copy_id,
			run: () => navigator.clipboard.writeText(connection.id),
		},
	];
</script>

<svelte:head>
	<title>{admin_copy.title} | {product.name}</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={admin_copy.title}
		description={admin_copy.description(
			data.membership?.tenant_name ?? '',
		)}
	>
		{#snippet actions()}
			<Badge variant="outline" class="gap-1.5 py-1">
				<ShieldIcon />
				{admin_copy.your_role}: {data.membership?.role}
			</Badge>
		{/snippet}
	</PageHeader>

	<div class="grid grid-cols-3 gap-3 sm:gap-4">
		{#each stats as stat (stat.label)}
			<button
				type="button"
				class="rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				onclick={() => (tab = stat.key)}
			>
				<Card.Root class="gap-2 transition-colors hover:bg-accent/50">
					<Card.Header>
						<Card.Description>{stat.label}</Card.Description>
						<Card.Action>
							<stat.icon
								class="hidden size-4 text-muted-foreground sm:block"
							/>
						</Card.Action>
						<Card.Title class="text-2xl tabular-nums sm:text-3xl">
							{stat.value}
						</Card.Title>
					</Card.Header>
				</Card.Root>
			</button>
		{/each}
	</div>

	<Tabs.Root bind:value={tab} class="gap-4">
		<Tabs.List>
			<Tabs.Trigger value="members">{admin_copy.members}</Tabs.Trigger
			>
			<Tabs.Trigger value="connections">
				{admin_copy.connections}
			</Tabs.Trigger>
			<Tabs.Trigger value="roles">{admin_copy.roles}</Tabs.Trigger>
		</Tabs.List>

		<Tabs.Content value="members">
			<div class="overflow-hidden rounded-xl border bg-card">
				<DataTable
					rows={[...members]}
					columns={member_columns}
					key={(member) => member.user_id}
					label={admin_copy.members_label}
					noun={admin_copy.members_noun}
					row_actions={member_actions}
				>
					{#snippet cell(member, column)}
						{#if column === 'role'}
							<div class="flex items-center gap-1.5">
								<Badge variant="outline">{member.role}</Badge>
								{#if member.email === data.email}
									<Badge variant="secondary">{admin_copy.you}</Badge>
								{/if}
							</div>
						{/if}
					{/snippet}
				</DataTable>
			</div>
		</Tabs.Content>

		<Tabs.Content value="connections" class="grid gap-4">
			<p class="text-sm text-muted-foreground">
				{admin_copy.connections_description}
			</p>
			<div class="overflow-hidden rounded-xl border bg-card">
				<DataTable
					rows={[...connections]}
					columns={connection_columns}
					key={(connection) => connection.id}
					label={admin_copy.connections_label}
					noun={admin_copy.connections_noun}
					row_actions={connection_actions}
				>
					{#snippet cell(connection, column)}
						{#if column === 'tools'}
							<div class="flex flex-wrap gap-1">
								{#each connection.capabilities as capability (capability)}
									<Badge variant="secondary">{capability}</Badge>
								{:else}
									<span class="text-muted-foreground">—</span>
								{/each}
							</div>
						{/if}
					{/snippet}
					{#snippet empty()}
						<Empty.Root>
							<Empty.Header>
								<Empty.Media variant="icon"><PlugIcon /></Empty.Media>
								<Empty.Description>
									{admin_copy.no_connections}
								</Empty.Description>
							</Empty.Header>
						</Empty.Root>
					{/snippet}
				</DataTable>
			</div>
			<Card.Root class="gap-3">
				<Card.Header>
					<Card.Title>{admin_copy.tools}</Card.Title>
					<Card.Description
						>{admin_copy.tools_description}</Card.Description
					>
				</Card.Header>
				<Card.Content class="flex flex-wrap gap-1.5">
					{#each tools as tool (tool)}
						<Badge variant="secondary" class="font-mono">{tool}</Badge
						>
					{:else}
						<span class="text-sm text-muted-foreground">
							{admin_copy.no_tools}
						</span>
					{/each}
				</Card.Content>
			</Card.Root>
		</Tabs.Content>

		<Tabs.Content value="roles" class="grid gap-4">
			<p class="text-sm text-muted-foreground">
				{admin_copy.roles_description}
			</p>
			<div class="overflow-hidden rounded-xl border bg-card">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head class="ps-4"
								>{admin_copy.resource}</Table.Head
							>
							{#each permissions.roles as role (role)}
								<Table.Head
									class={role === data.membership?.role
										? 'bg-muted/50'
										: ''}
								>
									{role}
									{#if role === data.membership?.role}
										<Badge variant="secondary" class="ms-1">
											{admin_copy.you}
										</Badge>
									{/if}
								</Table.Head>
							{/each}
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each permissions.matrix as row (row.resource)}
							<Table.Row>
								<Table.Cell class="ps-4 font-medium">
									{row.resource}
								</Table.Cell>
								{#each row.roles as cell (cell.role)}
									<Table.Cell
										class={cell.role === data.membership?.role
											? 'bg-muted/50'
											: ''}
									>
										{#if cell.actions.length === 0}
											<span class="text-muted-foreground">—</span>
										{:else}
											<div class="flex flex-wrap gap-1">
												{#each cell.actions as action (action)}
													<Badge variant="outline">{action}</Badge>
												{/each}
											</div>
										{/if}
									</Table.Cell>
								{/each}
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
		</Tabs.Content>
	</Tabs.Root>
</div>
