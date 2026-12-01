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
	{ title: groups.inside, slugs: ['how-its-built'] },
];
