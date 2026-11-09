<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { admin_copy, product } from '#lib/messaging.js';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import UsersIcon from '@lucide/svelte/icons/users';

	let { data } = $props();

	const planned = [
		{
			title: admin_copy.members,
			text: admin_copy.members_planned,
			icon: UsersIcon,
		},
		{
			title: admin_copy.connections,
			text: admin_copy.connections_planned,
			icon: PlugIcon,
		},
	];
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
						{#each data.roles as role (role)}
							<Table.Head>{role}</Table.Head>
						{/each}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.matrix as row (row.resource)}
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

	<div class="grid gap-4 md:grid-cols-2">
		{#each planned as section (section.title)}
			<Card.Root>
				<Card.Header>
					<Card.Title>{section.title}</Card.Title>
				</Card.Header>
				<Card.Content>
					<Empty.Root class="border border-dashed">
						<Empty.Header>
							<Empty.Media variant="icon">
								<section.icon />
							</Empty.Media>
							<Empty.Description>{section.text}</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				</Card.Content>
			</Card.Root>
		{/each}
	</div>
</div>
