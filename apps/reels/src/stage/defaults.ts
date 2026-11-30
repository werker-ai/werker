import type { Handlers } from '../kit/handlers.ts';

/** What every scene's workspace starts with. A scene may replace any. */
export const base_data = {
	email: 'sam@example.com',
	memberships: [
		{
			tenant_id: 't-1',
			tenant_name: 'Northwind Studio',
			tenant_slug: 'northwind',
			role: 'owner',
		},
	],
	membership: {
		tenant_id: 't-1',
		tenant_name: 'Northwind Studio',
		tenant_slug: 'northwind',
		role: 'owner',
	},
	can_admin: true,
	instance_admin: true,
	can_view_audit: true,
	run_permissions: {
		stop: true,
		archive: true,
		run_agent: true,
		run_workflow: true,
	},
	edit_permissions: { agent: true, workflow: true },
	delete_permissions: { agent: true },
	apple: true,
};

export const base_handlers = {
	watch_runs: () => ({ tenant_name: 'Northwind Studio', runs: [] }),
	watch_decisions: () => [],
	get_run_models: () => [
		{
			id: 'claude-opus-5-5',
			label: 'Claude Opus 5.5',
			adapter: 'anthropic',
		},
		{
			id: 'claude-sonnet-5-5',
			label: 'Claude Sonnet 5.5',
			adapter: 'anthropic',
		},
		{
			id: 'claude-haiku-5-5',
			label: 'Claude Haiku 5.5',
			adapter: 'anthropic',
		},
	],
	get_capabilities: () => [],
	get_dictation_ready: () => false,
	get_mentionable: () => ({
		connections: [],
		agents: [],
		workflows: [],
		projects: [],
		starters: [],
	}),
} satisfies Handlers;
