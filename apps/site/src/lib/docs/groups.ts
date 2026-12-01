/**
 * The groups the docs are listed in, and their order: the sidebar,
 * search, `llms.txt` and "read next". Every doc is in one.
 */
import { docs_copy } from '#lib/messaging.ts';

const { groups } = docs_copy;

export const doc_groups: readonly {
	readonly title: string;
	readonly slugs: readonly string[];
}[] = [
	{ title: groups.start, slugs: ['getting-started', 'examples'] },
	{
		title: groups.using,
		slugs: [
			'agents-and-workflows',
			'factories',
			'projects',
			'costs-and-traces',
			'cli',
			'mcp',
		],
	},
	{
		title: groups.running,
		slugs: [
			'self-hosting',
			'connections',
			'sandboxes',
			'users-and-access',
		],
	},
	{
		title: groups.engineering,
		slugs: [
			'how-its-built',
			'engineering/development',
			'engineering/architecture',
			'engineering/guardrails',
			'engineering/agents-workflows-factories',
			'engineering/factory-rooms',
			'engineering/creation-schema',
			'engineering/registry',
			'engineering/definition-versions',
			'engineering/decision-models',
			'engineering/generation-check',
			'engineering/capabilities',
			'engineering/integrations',
			'engineering/sandboxes',
			'engineering/projects',
			'engineering/database-and-events',
			'engineering/workspaces-and-access',
			'engineering/api-and-cli',
			'engineering/observability',
			'engineering/scores',
			'engineering/ui',
			'engineering/brand',
			'engineering/maps',
			'engineering/site-plan',
		],
	},
];
