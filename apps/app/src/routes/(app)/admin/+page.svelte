<script lang="ts">
	import AnalyticsPanel from '#lib/components/admin/analytics-panel.svelte';
	import AuditPanel from '#lib/components/admin/audit-panel.svelte';
	import ConnectionsPanel from '#lib/components/admin/connections/panel.svelte';
	import EmailSettings from '#lib/components/admin/email/settings.svelte';
	import MembersPanel from '#lib/components/admin/members-panel.svelte';
	import {
		available,
		usable,
	} from '#lib/components/admin/models/allowance.js';
	import ClassifierModel from '#lib/components/admin/models/classifier-model.svelte';
	import DictationModel from '#lib/components/admin/models/dictation-model.svelte';
	import ModelsPanel from '#lib/components/admin/models/panel.svelte';
	import PlanningModel from '#lib/components/admin/models/planning-model.svelte';
	import PriceSettings from '#lib/components/admin/price-settings.svelte';
	import RetentionSettings from '#lib/components/admin/retention-settings.svelte';
	import RolesPanel from '#lib/components/admin/roles-panel.svelte';
	import SandboxImagesCard from '#lib/components/admin/sandbox/images-card.svelte';
	import SandboxSettings from '#lib/components/admin/sandbox/settings.svelte';
	import UsagePanel from '#lib/components/admin/usage-panel.svelte';
	import WorkspaceName from '#lib/components/admin/workspace-name.svelte';
	import MemberKeys from '#lib/components/api-keys/member-keys.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import {
		admin_copy,
		analytics_copy,
		audit_copy,
		email_copy,
		product,
		retention_copy,
		sandboxes_copy,
		usage_copy,
	} from '#lib/messaging.js';
	import {
		get_connections,
		get_instance,
		get_members,
		get_models,
		get_permission_matrix,
	} from '#lib/remote/admin.remote.js';
	import { get_member_api_keys } from '#lib/remote/api-keys.remote.js';
	import { get_capabilities } from '#lib/remote/runs.remote.js';
	import { page } from '$app/state';
	import BoxIcon from '@lucide/svelte/icons/box';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import ShieldIcon from '@lucide/svelte/icons/shield';
	import UsersIcon from '@lucide/svelte/icons/users';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import { Badge } from '@werkerai/ui/badge';
	import * as Card from '@werkerai/ui/card';
	import * as Tabs from '@werkerai/ui/tabs';

	let { data } = $props();

	// One await for all seven, so none waits for another. The instance's
	// settings only for instance admins.
	const [
		permissions,
		members,
		connections,
		tools,
		model_settings,
		instance,
		member_keys,
	] = $derived(
		await Promise.all([
			get_permission_matrix(),
			get_members(),
			get_connections(),
			get_capabilities(),
			get_models(),
			data.instance_admin ? get_instance() : null,
			get_member_api_keys(),
		]),
	);

	// A link can open a tab: /admin?tab=connections or ?tab=sandboxes.
	const tabs = [
		'members',
		'connections',
		'models',
		'roles',
		'usage',
		'audit',
		'sandboxes',
		'email',
		'analytics',
		'retention',
	];

	const asked_tab = page.url.searchParams.get('tab') ?? '';
	let tab = $state(tabs.includes(asked_tab) ? asked_tab : 'members');

	const stats = $derived([
		{
			key: 'members',
			label: admin_copy.members,
			value: members.members.length,
			detail: admin_copy.stat_members(
				members.members.map((member) => member.role),
			),
			icon: UsersIcon,
		},
		{
			key: 'connections',
			label: admin_copy.connections,
			value: connections.length,
			detail: [
				...new Set(
					connections.map((connection) => connection.adapter),
				),
			].join(', '),
			icon: PlugIcon,
		},
		{
			key: 'connections',
			label: admin_copy.tools,
			value: tools.length,
			detail: tools.join(', '),
			icon: WrenchIcon,
		},
		{
			key: 'models',
			label: admin_copy.models,
			value: model_settings.models.filter(usable).length,
			detail: admin_copy.stat_models(
				model_settings.models.filter(available).length,
			),
			icon: BoxIcon,
		},
	]);
</script>

<svelte:head>
	<title>{admin_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={admin_copy.title}
		description={admin_copy.description}
	>
		{#snippet facts()}
			<WorkspaceName name={data.membership?.workspace_name ?? ''} />
		{/snippet}
		{#snippet actions()}
			<Badge variant="outline" class="gap-1.5 py-1">
				<ShieldIcon />
				{admin_copy.your_role}: {data.membership?.role}
			</Badge>
		{/snippet}
	</PageHeader>

	<!-- A compact summary that doubles as shortcuts to the tabs. -->
	<div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
		{#each stats as stat (stat.label)}
			<button
				type="button"
				class="rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				onclick={() => (tab = stat.key)}
			>
				<Card.Root class="py-3 transition-colors hover:bg-accent/50">
					<Card.Content class="flex items-center gap-3 px-4">
						<stat.icon
							class="hidden size-4 shrink-0 text-muted-foreground sm:block"
						/>
						<span class="grid min-w-0 flex-1">
							<span class="text-sm font-medium">{stat.label}</span>
							<span class="truncate text-xs text-muted-foreground">
								{stat.detail || admin_copy.stat_none}
							</span>
						</span>
						<span class="text-2xl font-semibold tabular-nums">
							{stat.value}
						</span>
					</Card.Content>
				</Card.Root>
			</button>
		{/each}
	</div>

	<Tabs.Root bind:value={tab} class="gap-4">
		<!-- Scrolls sideways on a phone rather than widening the page. -->
		<Tabs.List class="max-w-full justify-start overflow-x-auto">
			<Tabs.Trigger value="members">
				{admin_copy.members}
			</Tabs.Trigger>
			<Tabs.Trigger value="connections">
				{admin_copy.connections}
			</Tabs.Trigger>
			<Tabs.Trigger value="models">{admin_copy.models}</Tabs.Trigger>
			<Tabs.Trigger value="roles">{admin_copy.roles}</Tabs.Trigger>
			<Tabs.Trigger value="usage">{usage_copy.tab}</Tabs.Trigger>
			<Tabs.Trigger value="audit">{audit_copy.tab}</Tabs.Trigger>
			{#if instance}
				<Tabs.Trigger value="sandboxes">
					{sandboxes_copy.tab}
				</Tabs.Trigger>
				<Tabs.Trigger value="email">{email_copy.tab}</Tabs.Trigger>
				<Tabs.Trigger value="analytics">
					{analytics_copy.tab}
				</Tabs.Trigger>
				<Tabs.Trigger value="retention">
					{retention_copy.tab}
				</Tabs.Trigger>
			{/if}
		</Tabs.List>

		<Tabs.Content value="members" class="grid gap-4">
			<MembersPanel access={members} email={data.email} />
			{#if members.can_change_role}
				<MemberKeys
					keys={member_keys}
					members={members.members}
					grantable={members.grantable}
					email={data.email}
				/>
			{/if}
		</Tabs.Content>

		<Tabs.Content value="connections" class="grid gap-4">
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
		</Tabs.Content>

		<Tabs.Content value="models" class="grid gap-4">
			<PlanningModel />
			<DictationModel />
			<ClassifierModel />
			<ModelsPanel settings={model_settings} />
		</Tabs.Content>

		<Tabs.Content value="roles" class="grid gap-4">
			<RolesPanel
				resources={permissions.resources}
				roles={permissions.roles}
			/>
		</Tabs.Content>

		<Tabs.Content value="usage">
			{#if tab === 'usage'}
				<UsagePanel />
			{/if}
		</Tabs.Content>

		<Tabs.Content value="audit">
			{#if tab === 'audit'}
				<AuditPanel />
			{/if}
		</Tabs.Content>

		{#if instance}
			<Tabs.Content value="sandboxes" class="grid gap-4">
				<SandboxSettings settings={instance} />
				{#if tab === 'sandboxes'}
					<div class="max-w-5xl">
						<!-- A hosted provider cannot start a sandbox without its key. -->
						<SandboxImagesCard
							sandboxes_on={!!instance.sandbox_host &&
								(instance.sandbox_adapter === 'docker-gvisor' ||
									instance.sandbox_key_set)}
						/>
					</div>
					<PriceSettings />
				{/if}
			</Tabs.Content>

			<Tabs.Content value="email">
				{#if tab === 'email'}
					<EmailSettings email={data.email} />
				{/if}
			</Tabs.Content>

			<Tabs.Content value="analytics">
				{#if tab === 'analytics'}
					<AnalyticsPanel />
				{/if}
			</Tabs.Content>

			<Tabs.Content value="retention">
				{#if tab === 'retention'}
					<RetentionSettings />
				{/if}
			</Tabs.Content>
		{/if}
	</Tabs.Root>
</div>
