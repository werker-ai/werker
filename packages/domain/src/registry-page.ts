import {
	abilities,
	adapters,
	capabilities,
	record_tables,
	services,
	things,
	tools,
	triggers,
	type RegistryStatus,
} from './registry.ts';

type Listed = {
	readonly status: RegistryStatus;
	readonly summary: string;
	readonly reason?: string;
};

const groups: readonly (readonly [string, Record<string, Listed>])[] =
	[
		['thing', things],
		['trigger', triggers],
		['ability', abilities],
	];

const headings: readonly (readonly [
	RegistryStatus,
	string,
	string,
])[] = [
	[
		'offered',
		'Offered to the generator',
		'Built, and the generator can use it when it turns a description into a plan.',
	],
	[
		'built',
		'Built, not offered to the generator',
		'A person or the platform can use these; the generator cannot. Each says why.',
	],
	[
		'planned',
		'Planned',
		'Not built. The generator can name one as the reason a request cannot be met.',
	],
];

function entries_with(status: RegistryStatus) {
	return groups.flatMap(([kind, entries]) =>
		Object.entries(entries)
			.filter(([, entry]) => entry.status === status)
			.map(([id, entry]) => {
				const why = entry.reason ? ` Why: ${entry.reason}` : '';

				return `- ${kind} \`${id}\`: ${entry.summary}${why}`;
			}),
	);
}

/**
 * The registry as a page: what the generator is offered, what is
 * built but not offered and why, and what is planned. Kept in
 * apps/site/src/content/docs/engineering/registry.md; a test fails
 * when the two differ.
 */
export function registry_page() {
	const sections = headings.flatMap(([status, title, meaning]) => [
		`## ${title}`,
		meaning,
		entries_with(status).join('\n'),
	]);

	const tool_lines = Object.entries(tools).map(([name, tool]) => {
		const provides: readonly string[] = tool.provides;

		const notes = [
			provides.length ? `provides ${provides.join(', ')}` : '',
			'only' in tool
				? `only in a ${tool.only.replace('_', ' ')}`
				: '',
			'member_selectable' in tool
				? 'a factory member can be allowed it'
				: '',
			'generator_reads' in tool
				? 'the generator can call it to look at what is connected'
				: '',
		].filter(Boolean);

		return `- \`${name}\`: ${notes.join('; ')}`;
	});

	const adapter_lines = Object.entries(adapters).map(
		([name, adapter]) => {
			const gives =
				adapter.kind === 'service'
					? `: gives a run ${adapter.tools.join(', ')}`
					: '';

			return `- \`${name}\` (${adapter.kind})${gives}`;
		},
	);

	const capability_lines = Object.entries(capabilities).map(
		([name, capability]) =>
			`- \`${name}@${capability.version}\`: the \`${capability.tool}\` tool`,
	);

	const service_lines = Object.entries(services).map(
		([name, service]) =>
			`- \`${name}\` (${service.adapter}, ${new URL(service.base_url).host}): ${service.offers.map((offer) => offer.ability).join(', ')}`,
	);

	const record_lines = Object.entries(record_tables).map(
		([table, entry]) => `- \`${table}\`: ${entry.reason}`,
	);

	return [
		'---',
		'title: Registry',
		"description: 'Every part the platform has, by whether the generator can use it. Generated.'",
		'updated: 2026-12-01',
		'aliases: [offered, built not offered, planned]',
		'---',
		'',
		'# Registry',
		'',
		[
			'Every part the platform has, by whether the generator can use it.',
			'Generated from `packages/domain/src/registry.ts` by',
			'`pnpm docs:registry`; do not edit. See',
			'[Creation schema (proposal)](creation-schema.md).',
		].join('\n'),
		'',
		[
			...sections,
			'## Tools',
			tool_lines.join('\n'),
			'## Capabilities',
			capability_lines.join('\n'),
			'## Connection adapters',
			adapter_lines.join('\n'),
			'## Services',
			'A connection made from one of these keeps its name, so a plan knows what the connection can do.',
			service_lines.join('\n'),
			'## Tables that are records, not things',
			record_lines.join('\n'),
		].join('\n\n'),
		'',
	].join('\n');
}
