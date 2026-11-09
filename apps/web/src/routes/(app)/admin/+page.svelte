<script lang="ts">
	import {
		get_connections,
		get_members,
		get_permission_matrix,
	} from '#lib/admin.remote.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { admin_copy, product } from '#lib/messaging.js';
	import PlugIcon from '@lucide/svelte/icons/plug';

	let { data } = $props();

	const permissions = $derived(await get_permission_matrix());
	const members = $derived(await get_members());
	const connections = $derived(await get_connections());

	const date = (value: string) =>
		new Date(value).toLocaleDateString(undefined, {
			dateStyle: 'medium',
		});
</script>

<svelte:head>
	<title>{admin_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={admin_copy.title}
		description={admin_copy.description}
	/>

	<div class="grid gap-4 sm:grid-cols-2">
		<Card.Root class="gap-2">
			<Card.Header>
				<Card.Description>{admin_copy.tenant}</Card.Description>
				<Card.Title class="text-xl">
					{data.membership?.tenant_name}
				</Card.Title>
			</Card.Header>
		</Card.Root>
		<Card.Root class="gap-2">
			<Card.Header>
				<Card.Description>{admin_copy.your_role}</Card.Description>
				<Card.Title class="text-xl"
					>{data.membership?.role}</Card.Title
				>
			</Card.Header>
		</Card.Root>
	</div>

	<Card.Root>
		<Card.Header>
			<Card.Title>{admin_copy.members}</Card.Title>
			<Card.Description
				>{admin_copy.members_description}</Card.Description
			>
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{admin_copy.email}</Table.Head>
						<Table.Head>{admin_copy.role}</Table.Head>
						<Table.Head class="text-end"
							>{admin_copy.joined}</Table.Head
						>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each members as member (member.user_id)}
						<Table.Row>
							<Table.Cell class="font-medium"
								>{member.email}</Table.Cell
							>
							<Table.Cell>
								<Badge variant="outline">{member.role}</Badge>
							</Table.Cell>
							<Table.Cell class="text-end text-muted-foreground">
								{date(member.joined_at)}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{admin_copy.connections}</Card.Title>
			<Card.Description>
				{admin_copy.connections_description}
			</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if connections.length === 0}
				<Empty.Root class="border border-dashed">
					<Empty.Header>
						<Empty.Media variant="icon"><PlugIcon /></Empty.Media>
						<Empty.Description
							>{admin_copy.no_connections}</Empty.Description
						>
					</Empty.Header>
				</Empty.Root>
			{:else}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>{admin_copy.provider}</Table.Head>
							<Table.Head>{admin_copy.base_url}</Table.Head>
							<Table.Head>{admin_copy.capabilities}</Table.Head>
							<Table.Head class="text-end"
								>{admin_copy.added}</Table.Head
							>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each connections as connection (connection.id)}
							<Table.Row>
								<Table.Cell class="font-medium">
									{connection.adapter}
								</Table.Cell>
								<Table.Cell
									class="font-mono text-xs text-muted-foreground"
								>
									{connection.base_url ?? '—'}
								</Table.Cell>
								<Table.Cell>
									<div class="flex flex-wrap gap-1">
										{#each connection.capabilities as capability (capability)}
											<Badge variant="secondary">{capability}</Badge>
										{:else}
											<span class="text-muted-foreground">—</span>
										{/each}
									</div>
								</Table.Cell>
								<Table.Cell class="text-end text-muted-foreground">
									{date(connection.created_at)}
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{admin_copy.roles}</Card.Title>
			<Card.Description
				>{admin_copy.roles_description}</Card.Description
			>
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{admin_copy.resource}</Table.Head>
						{#each permissions.roles as role (role)}
							<Table.Head>{role}</Table.Head>
						{/each}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each permissions.matrix as row (row.resource)}
						<Table.Row>
							<Table.Cell class="font-medium"
								>{row.resource}</Table.Cell
							>
							{#each row.roles as cell (cell.role)}
								<Table.Cell>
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
		</Card.Content>
	</Card.Root>
</div>
