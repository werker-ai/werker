import {
	connection_copy,
	service_copy,
	type ServiceText,
} from '#lib/messaging.js';
import type { ServiceLogoName } from '#lib/connections/service-logos.js';
import {
	services as registry_services,
	type ConnectionSummary,
	type ServiceId,
} from '@werkerai/domain';

export type ServiceCategory = keyof typeof connection_copy.categories;

/** What a connection gives a run. */
export type ServiceAccess = keyof typeof connection_copy.access;

/** Endpoint and authentication a catalogue entry fills in for the user. */
export type ServicePreset = {
	readonly base_url: string;
	readonly auth: 'bearer' | 'header' | 'none';
	readonly header_name?: string;
	readonly check_path?: string;
};

/**
 * One thing a workspace can connect. Every entry is saved through an
 * implemented adapter: a model provider, `github`, `http` or `mcp`.
 * An entry with a `preset` asks only for a name and a credential; one
 * without asks for the endpoint too.
 */
export type ServiceEntry = {
	/** Key into `service_copy`; a model provider's is its adapter. */
	readonly id: string;
	readonly adapter: string;
	readonly category: ServiceCategory;
	readonly access: readonly ServiceAccess[];
	/** Without a logo the category icon shows. */
	readonly logo?: ServiceLogoName;
	readonly preset?: ServicePreset;
	/** Where the service issues the credential. */
	readonly key_url?: string;
	/**
	 * The registry service a connection made from this entry is saved
	 * as, which says what the connection can do.
	 */
	readonly service?: ServiceId;
};

/** Where each web service issues its key. */
const web_key_urls = {
	tavily: 'https://app.tavily.com/home',
	brave: 'https://api-dashboard.search.brave.com/app/keys',
	kagi: 'https://kagi.com/settings/api',
	firecrawl: 'https://www.firecrawl.dev/app/api-keys',
	exa: 'https://dashboard.exa.ai/api-keys',
	linkup: 'https://app.linkup.so/api-keys',
} satisfies Record<ServiceId, string>;

/** Each web service's logo. */
const web_logos = {
	tavily: 'tavily',
	brave: 'brave',
	kagi: 'kagi',
	firecrawl: 'firecrawl',
	exa: 'exa',
	linkup: 'linkup',
} satisfies Record<ServiceId, ServiceLogoName>;

/**
 * Web search and page-fetching services, from the registry: their
 * endpoints and authentication are the registry's, so a plan can rely
 * on what a connection made from one can do.
 */
const web_services: readonly ServiceEntry[] = Object.keys(
	registry_services,
)
	.filter((id): id is ServiceId => id in registry_services)
	.map((id) => ({
		id,
		adapter: registry_services[id].adapter,
		category: 'web',
		access: ['api'],
		logo: web_logos[id],
		preset: registry_services[id],
		key_url: web_key_urls[id],
		service: id,
	}));

/**
 * Presets were checked on 2026-11-17: the no-credential MCP servers
 * listed their tools through `packages/connections`, and the others
 * rejected an invalid credential at the check path.
 */
const services: readonly ServiceEntry[] = [
	{
		id: 'github',
		adapter: 'github',
		category: 'code',
		access: ['api', 'git'],
		logo: 'github',
		key_url: 'https://github.com/settings/personal-access-tokens',
	},
	{
		id: 'github-app',
		adapter: 'github',
		category: 'code',
		access: ['api', 'git'],
		logo: 'github',
	},
	{
		id: 'github-mcp',
		adapter: 'mcp',
		category: 'code',
		access: ['mcp'],
		logo: 'github',
		preset: {
			base_url: 'https://api.githubcopilot.com/mcp/',
			auth: 'bearer',
		},
		key_url: 'https://github.com/settings/personal-access-tokens',
	},
	{
		id: 'gitlab',
		adapter: 'http',
		category: 'code',
		access: ['api'],
		logo: 'gitlab',
		preset: {
			base_url: 'https://gitlab.com/api/v4',
			auth: 'bearer',
			check_path: '/user',
		},
		key_url:
			'https://gitlab.com/-/user_settings/personal_access_tokens',
	},
	{
		id: 'slack',
		adapter: 'http',
		category: 'messaging',
		access: ['api'],
		logo: 'slack',
		preset: {
			base_url: 'https://slack.com/api',
			auth: 'bearer',
			check_path: '/auth.test',
		},
		key_url: 'https://api.slack.com/apps',
	},
	{
		id: 'discord',
		adapter: 'http',
		category: 'messaging',
		access: ['api'],
		logo: 'discord',
		preset: {
			base_url: 'https://discord.com/api/v10',
			auth: 'header',
			header_name: 'Authorization',
			check_path: '/users/@me',
		},
		key_url: 'https://discord.com/developers/applications',
	},
	{
		id: 'linear',
		adapter: 'mcp',
		category: 'business',
		access: ['mcp'],
		logo: 'linear',
		preset: {
			base_url: 'https://mcp.linear.app/mcp',
			auth: 'bearer',
		},
		key_url: 'https://linear.app/settings/account/security',
	},
	{
		id: 'stripe',
		adapter: 'mcp',
		category: 'business',
		access: ['mcp'],
		logo: 'stripe',
		preset: { base_url: 'https://mcp.stripe.com', auth: 'bearer' },
		key_url: 'https://dashboard.stripe.com/apikeys',
	},
	{
		id: 'cloudflare',
		adapter: 'http',
		category: 'cloud',
		access: ['api'],
		logo: 'cloudflare',
		preset: {
			base_url: 'https://api.cloudflare.com/client/v4',
			auth: 'bearer',
			check_path: '/user/tokens/verify',
		},
		key_url: 'https://dash.cloudflare.com/profile/api-tokens',
	},
	{
		id: 'vercel',
		adapter: 'http',
		category: 'cloud',
		access: ['api'],
		logo: 'vercel',
		preset: {
			base_url: 'https://api.vercel.com',
			auth: 'bearer',
			check_path: '/v2/user',
		},
		key_url: 'https://vercel.com/account/tokens',
	},
	{
		id: 'context7',
		adapter: 'mcp',
		category: 'docs',
		access: ['mcp'],
		logo: 'context7',
		preset: {
			base_url: 'https://mcp.context7.com/mcp',
			auth: 'none',
		},
	},
	{
		id: 'deepwiki',
		adapter: 'mcp',
		category: 'docs',
		access: ['mcp'],
		logo: 'deepwiki',
		preset: {
			base_url: 'https://mcp.deepwiki.com/mcp',
			auth: 'none',
		},
	},
	{
		id: 'svelte',
		adapter: 'mcp',
		category: 'docs',
		access: ['mcp'],
		logo: 'svelte',
		preset: { base_url: 'https://mcp.svelte.dev/mcp', auth: 'none' },
	},
	{
		id: 'cloudflare-docs',
		adapter: 'mcp',
		category: 'docs',
		access: ['mcp'],
		logo: 'cloudflare',
		preset: {
			base_url: 'https://docs.mcp.cloudflare.com/mcp',
			auth: 'none',
		},
	},
	...web_services,
	{
		id: 'http',
		adapter: 'http',
		category: 'custom',
		access: ['api'],
	},
	{
		id: 'mcp',
		adapter: 'mcp',
		category: 'custom',
		access: ['mcp'],
		logo: 'modelcontextprotocol',
	},
];

/** The category filters, in display order. */
export const service_categories: readonly ServiceCategory[] = [
	'models',
	'code',
	'messaging',
	'business',
	'cloud',
	'web',
	'docs',
	'custom',
];

/** Logo and key page for the model adapters that have them. */
const model_details: readonly Pick<
	ServiceEntry,
	'id' | 'logo' | 'key_url'
>[] = [
	{
		id: 'openai',
		logo: 'openai',
		key_url: 'https://platform.openai.com/api-keys',
	},
	{
		id: 'anthropic',
		logo: 'anthropic',
		key_url: 'https://platform.claude.com/settings/keys',
	},
	{
		id: 'google',
		logo: 'googlegemini',
		key_url: 'https://aistudio.google.com/apikey',
	},
	{
		id: 'openrouter',
		logo: 'openrouter',
		key_url: 'https://openrouter.ai/settings/keys',
	},
	{
		id: 'mistral',
		logo: 'mistralai',
		key_url: 'https://console.mistral.ai/api-keys',
	},
	{
		id: 'groq',
		logo: 'groq',
		key_url: 'https://console.groq.com/keys',
	},
	{ id: 'xai', logo: 'x', key_url: 'https://console.x.ai' },
	{
		id: 'fireworks',
		logo: 'fireworks',
		key_url: 'https://app.fireworks.ai/settings/users/api-keys',
	},
	{ id: 'typesafe', logo: 'typesafe' },
];

function model_entry(adapter: string): ServiceEntry {
	return {
		id: adapter,
		adapter,
		category: 'models',
		access: ['models'],
		...model_details.find((detail) => detail.id === adapter),
	};
}

/** Everything connectable: the implemented model adapters, then services. */
export function service_catalog(
	model_adapters: readonly string[],
): readonly ServiceEntry[] {
	return [...model_adapters.map(model_entry), ...services];
}

/** An entry's name and description; an unlisted model adapter shows its ID. */
export function service_text(entry: ServiceEntry): ServiceText {
	const listed = Object.entries(service_copy).find(
		([id]) => id === entry.id,
	);

	return listed
		? listed[1]
		: { name: entry.id, description: connection_copy.model_fallback };
}

const same_endpoint = (left: string, right: string) =>
	left.replace(/\/+$/, '').toLowerCase() ===
	right.replace(/\/+$/, '').toLowerCase();

/**
 * The entry a saved connection was made from. A GitHub connection is
 * the App's entry when it authenticates as a GitHub App, else the
 * token's. An HTTP or MCP connection matches a preset by endpoint,
 * else the custom entry; an adapter outside the catalogue is shown as
 * a model provider.
 */
export function service_for(
	connection: Pick<ConnectionSummary, 'adapter' | 'base_url'> & {
		config?: ConnectionSummary['config'];
	},
	catalog: readonly ServiceEntry[],
): ServiceEntry {
	const app = connection.config?.app !== undefined;

	const candidates = catalog.filter(
		(entry) =>
			entry.adapter === connection.adapter &&
			(entry.adapter !== 'github' ||
				(entry.id === 'github-app') === app),
	);

	const { base_url } = connection;

	return (
		candidates.find(
			(entry) =>
				entry.preset &&
				base_url &&
				same_endpoint(entry.preset.base_url, base_url),
		) ??
		candidates.find((entry) => !entry.preset) ??
		model_entry(connection.adapter)
	);
}

/** The words a search for an entry matches: name, description, ID, category and access. */
export function service_keywords(entry: ServiceEntry): string[] {
	const text = service_text(entry);

	return [
		text.name,
		text.description,
		entry.id,
		connection_copy.categories[entry.category],
		...entry.access.map((access) => connection_copy.access[access]),
	];
}

/**
 * A `Command` filter that keeps an item when its value or keywords
 * contain every word of the search. The default filter is fuzzy, so
 * "slack" also matched GitHub's description letter by letter.
 */
export function words_filter(
	value: string,
	search: string,
	keywords: readonly string[] = [],
): number {
	const haystack = [value, ...keywords].join(' ').toLowerCase();

	return search
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => haystack.includes(word))
		? 1
		: 0;
}
