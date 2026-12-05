import { finished_run_statuses } from '@werkerai/domain';
import type { MapLink, MapStage } from './types.ts';

/** The rows of the process map, top to bottom. */
export const process_rows = [
	'set_up',
	'create',
	'start',
	'work',
	'follow',
	'factories',
] as const;

export type ProcessRow = (typeof process_rows)[number];

const row = (name: ProcessRow) => process_rows.indexOf(name);

/**
 * How work moves through Werker, one stage per card. The words are in
 * `messaging/maps.ts`; what each stage creates and uses is named by
 * registry id, and `process-map.test.ts` fails when the registry, a
 * run status, a page or a source file is not accounted for here.
 */
export const process_stages = [
	{
		id: 'sign_in',
		kind: 'person',
		row: row('set_up'),
		column: 0,
		route: '/settings',
		things: ['workspace', 'role_override'],
		tables: [
			'api_keys',
			'auth.session',
			'auth.account',
			'auth.verification',
			'auth.invitation',
		],
		sources: [
			'apps/site/src/content/docs/engineering/workspaces-and-access.md',
			'packages/auth/README.md',
		],
	},
	{
		id: 'connect',
		kind: 'person',
		row: row('set_up'),
		column: 1,
		route: '/admin/connections',
		things: ['connection', 'capability_binding', 'model_allow_list'],
		tables: ['connection_models'],
		adapters: ['model', 'service'],
		sources: [
			'apps/site/src/content/docs/engineering/integrations.md',
			'apps/site/src/content/docs/engineering/capabilities.md',
		],
	},
	{
		id: 'sandbox_settings',
		kind: 'person',
		row: row('set_up'),
		column: 2,
		route: '/admin/sandboxes',
		things: ['instance_settings'],
		adapters: ['sandbox'],
		sources: ['apps/site/src/content/docs/engineering/sandboxes.md'],
	},
	{
		id: 'describe',
		kind: 'person',
		row: row('create'),
		column: 0,
		route: '/new',
		triggers: ['now'],
		sources: [
			'apps/app/src/lib/components/creation/creation-view.svelte',
			'apps/site/src/content/docs/engineering/agents-workflows-factories.md',
		],
	},
	{
		id: 'generate',
		kind: 'worker',
		row: row('create'),
		column: 1,
		tools: ['define_workflow', 'define_factory'],
		sources: [
			'packages/runtime/src/workflow/generate/brief.ts',
			'packages/runtime/src/workflow/define/workflow.ts',
		],
	},
	{
		id: 'plan',
		kind: 'worker',
		row: row('create'),
		column: 2,
		abilities: ['standing_input', 'file_input', 'delivery'],
		sources: [
			'packages/rules/src/creation/plan.ts',
			'apps/site/src/content/docs/engineering/registry.md',
		],
	},
	{
		id: 'creation_pause',
		kind: 'person',
		row: row('create'),
		column: 3,
		route: '/new',
		tools: ['request_details', 'propose_brief', 'look_up'],
		statuses: ['needs_input'],
		sources: [
			'apps/app/src/lib/components/creation/creation-questions.svelte',
			'apps/app/src/lib/components/creation/creation-brief.svelte',
			'apps/app/src/lib/components/creation/creation-setup.svelte',
		],
	},
	{
		id: 'save',
		kind: 'worker',
		row: row('create'),
		column: 4,
		route: '/workflows',
		things: ['agent', 'workflow'],
		tables: ['definition_versions'],
		sources: [
			'apps/site/src/content/docs/engineering/agents-workflows-factories.md',
			'apps/site/src/content/docs/engineering/definition-versions.md',
		],
	},
	{
		id: 'incoming_work',
		kind: 'app',
		row: row('start'),
		column: 0,
		triggers: ['event'],
		sources: [
			'apps/site/src/content/docs/engineering/agents-workflows-factories.md',
		],
	},
	{
		id: 'schedule',
		kind: 'worker',
		row: row('start'),
		column: 1,
		route: '/workflows',
		things: ['schedule'],
		triggers: ['schedule'],
		sources: ['packages/core/src/schedules.ts'],
	},
	{
		id: 'queue',
		kind: 'app',
		row: row('start'),
		column: 2,
		route: '/runs',
		things: ['run'],
		statuses: ['queued'],
		sources: [
			'apps/site/src/content/docs/engineering/database-and-events.md',
		],
	},
	{
		id: 'claim',
		kind: 'worker',
		row: row('start'),
		column: 3,
		things: ['workspace_limit'],
		// The claimed run's durable state, until it finishes.
		tables: [
			'durable.runs',
			'durable.record_ids',
			'durable.conversations',
			'durable.entries',
			'durable.tasks',
			'durable.submissions',
			'durable.documents',
			'durable.document_revisions',
		],
		statuses: ['running'],
		sources: [
			'apps/site/src/content/docs/engineering/database-and-events.md',
			'packages/runtime/README.md',
		],
	},
	{
		id: 'sandbox',
		kind: 'sandbox',
		row: row('start'),
		column: 4,
		abilities: ['shell', 'files', 'web', 'provider_api'],
		sources: ['apps/site/src/content/docs/engineering/sandboxes.md'],
	},
	{
		id: 'step',
		kind: 'sandbox',
		row: row('work'),
		column: 0,
		things: ['equipment'],
		tables: [
			'run_events',
			'observability.run_usage',
			'observability.run_spans',
		],
		tools: [
			'codemode',
			'classify',
			'classify_rows',
			'shell',
			'connections_list',
			'connection_request',
			'mcp_list_tools',
			'mcp_call_tool',
			'github_git',
		],
		abilities: [
			'code',
			'classify',
			'http_service',
			'mcp_service',
			'github_git',
			'web_search',
		],
		sources: [
			'packages/runtime/src/workflow/step/brief.ts',
			'apps/site/src/content/docs/engineering/capabilities.md',
		],
	},
	{
		id: 'step_result',
		kind: 'worker',
		row: row('work'),
		column: 1,
		tools: ['finish_step'],
		statuses: ['done', 'failed', 'needs_input'],
		things: ['project'],
		sources: [
			'packages/runtime/src/workflow/step/tools.ts',
			'packages/runtime/src/project/files.ts',
			'packages/runtime/src/project/project.ts',
			'apps/site/src/content/docs/engineering/projects.md',
		],
	},
	{
		id: 'answer',
		kind: 'person',
		row: row('work'),
		column: 2,
		route: '/decisions',
		abilities: ['ask_user'],
		statuses: ['needs_input'],
		sources: [
			'apps/site/src/content/docs/engineering/agents-workflows-factories.md',
		],
	},
	{
		id: 'result',
		kind: 'app',
		row: row('work'),
		column: 3,
		route: '/runs',
		statuses: [...finished_run_statuses],
		sources: [
			'apps/site/src/content/docs/engineering/agents-workflows-factories.md',
		],
	},
	{
		id: 'audit',
		kind: 'app',
		row: row('follow'),
		column: 2,
		route: '/admin/audit',
		tables: [
			'audit_events',
			'audit_event_entities',
			'analytics.page_views',
			'analytics.page_view_salt',
			'emails',
		],
		sources: [
			'apps/site/src/content/docs/engineering/workspaces-and-access.md',
		],
	},
	{
		id: 'history',
		kind: 'app',
		row: row('follow'),
		column: 1,
		route: '/agents',
		tables: ['definition_versions'],
		sources: [
			'apps/site/src/content/docs/engineering/definition-versions.md',
		],
	},
	{
		id: 'live',
		kind: 'app',
		row: row('follow'),
		column: 0,
		route: '/dashboard',
		tables: ['run_events'],
		sources: [
			'packages/core/src/feeds/run-feeds.ts',
			'apps/site/src/content/docs/engineering/database-and-events.md',
		],
	},
	{
		id: 'observe',
		kind: 'app',
		row: row('follow'),
		column: 3,
		route: '/observability/overview',
		things: ['score', 'instance_prices'],
		tables: [
			'observability.run_usage',
			'observability.run_spans',
			'observability.run_scores',
			'observability.run_totals',
			'observability.run_agent_totals',
		],
		sources: [
			'apps/site/src/content/docs/engineering/observability.md',
			'apps/site/src/content/docs/engineering/scores.md',
		],
	},
	{
		id: 'factory',
		kind: 'person',
		row: row('factories'),
		column: 0,
		route: '/factories',
		things: [
			'factory',
			'factory_member',
			'factory_team',
			'factory_starter',
			'factory_workflow',
		],
		sources: [
			'apps/site/src/content/docs/engineering/factory-rooms.md',
		],
	},
	{
		id: 'team_change',
		kind: 'worker',
		row: row('factories'),
		column: 1,
		tools: ['propose_starter_change'],
		// A factory's team or a starter, changed by asking.
		tables: ['starter_changes'],
		sources: [
			'packages/core/src/starters/changes.ts',
			'packages/runtime/src/run/factory/team-fit.ts',
			'packages/runtime/src/workflow/starter/phase.ts',
		],
	},
	{
		id: 'room',
		kind: 'person',
		row: row('factories'),
		column: 2,
		route: '/factories',
		things: ['room', 'factory_message'],
		sources: [
			'apps/site/src/content/docs/engineering/factory-rooms.md',
		],
	},
	{
		id: 'turn',
		kind: 'worker',
		row: row('factories'),
		column: 3,
		tools: ['ask_members', 'open_room'],
		abilities: ['team'],
		sources: [
			'apps/site/src/content/docs/engineering/factory-rooms.md',
		],
	},
] as const satisfies readonly MapStage[];

export type ProcessStageId = (typeof process_stages)[number]['id'];

export type ProcessLinkLabel =
	| 'ready'
	| 'missing'
	| 'answers'
	| 'next_step'
	| 'asks'
	| 'resumes'
	| 'is_a_run'
	| 'replies';

export const process_links: readonly MapLink<
	ProcessStageId,
	ProcessLinkLabel
>[] = [
	{ from: 'sign_in', to: 'connect' },
	{ from: 'connect', to: 'sandbox_settings' },
	{ from: 'connect', to: 'plan', label: 'ready' },
	{ from: 'describe', to: 'generate' },
	{ from: 'generate', to: 'plan' },
	{ from: 'plan', to: 'creation_pause', label: 'missing' },
	{ from: 'creation_pause', to: 'generate', label: 'answers' },
	{ from: 'plan', to: 'save' },
	{ from: 'save', to: 'queue' },
	{ from: 'save', to: 'history' },
	{ from: 'incoming_work', to: 'queue' },
	{ from: 'schedule', to: 'queue' },
	{ from: 'queue', to: 'claim' },
	{ from: 'claim', to: 'sandbox' },
	{ from: 'sandbox', to: 'step' },
	{ from: 'step', to: 'step_result' },
	{ from: 'step_result', to: 'step', label: 'next_step' },
	{ from: 'step_result', to: 'answer', label: 'asks' },
	{ from: 'answer', to: 'queue', label: 'resumes' },
	{ from: 'step_result', to: 'result' },
	{ from: 'step', to: 'live' },
	{ from: 'result', to: 'observe' },
	{ from: 'factory', to: 'team_change' },
	{ from: 'team_change', to: 'room' },
	{ from: 'room', to: 'turn' },
	{ from: 'turn', to: 'room', label: 'replies' },
	{ from: 'turn', to: 'queue', label: 'is_a_run' },
];
