export type ServiceText = {
	readonly name: string;
	readonly description: string;
	readonly key?: string;
	readonly key_hint?: string;
};

/**
 * Names and descriptions for the service catalogue, by entry ID
 * (`lib/connections/catalog.ts`). `key` names the credential as the
 * service does; `key_hint` says which one to use.
 */
export const service_copy = {
	openai: {
		name: 'OpenAI',
		description: 'GPT models for agents and workflows.',
		key: 'API key',
	},
	anthropic: {
		name: 'Anthropic',
		description: 'Claude models for agents and workflows.',
		key: 'API key',
	},
	google: {
		name: 'Google Gemini',
		description: 'Gemini models through the Gemini API.',
		key: 'API key',
	},
	openrouter: {
		name: 'OpenRouter',
		description: 'Models from many providers through one key.',
		key: 'API key',
	},
	mistral: {
		name: 'Mistral',
		description: 'Mistral and Codestral models.',
		key: 'API key',
	},
	groq: {
		name: 'Groq',
		description: 'Open models served by Groq.',
		key: 'API key',
	},
	xai: {
		name: 'xAI',
		description: 'Grok models.',
		key: 'API key',
	},
	fireworks: {
		name: 'Fireworks AI',
		description: 'Open models served by Fireworks.',
		key: 'API key',
	},
	typesafe: {
		name: 'TypeSafe',
		description: 'Classifier models for structured decisions.',
		key: 'API key',
		key_hint:
			'Testing TypeSafe makes a small classification request and may incur usage.',
	},
	github: {
		name: 'GitHub',
		description:
			'Read repositories, pull requests and checks, and work with Git from a sandbox.',
		key: 'Personal access token',
		key_hint:
			'Workspace runs can use this connection. Give the token access only to repositories intended for this workspace.',
	},
	'github-app': {
		name: 'GitHub App',
		description:
			'Pick repositories on GitHub’s own screen; sandboxes clone them with tokens that expire within an hour.',
	},
	'github-mcp': {
		name: 'GitHub MCP',
		description:
			'GitHub’s own MCP server: issues, pull requests, code search and Actions as tools.',
		key: 'Personal access token',
	},
	gitlab: {
		name: 'GitLab',
		description:
			'Call the GitLab.com API for projects, merge requests and pipelines.',
		key: 'Personal access token',
		key_hint:
			'For a self-managed GitLab, use HTTP API with your own endpoint.',
	},
	slack: {
		name: 'Slack',
		description:
			'Post messages and read channels through the Slack Web API.',
		key: 'Bot token',
		key_hint:
			'Starts with xoxb-. Create a Slack app, add the scopes this work needs and install it to your workspace.',
	},
	discord: {
		name: 'Discord',
		description: 'Send messages and read channels as a Discord bot.',
		key: 'Bot token',
		key_hint:
			'Enter the word Bot, a space, then the token from your application’s Bot page.',
	},
	linear: {
		name: 'Linear',
		description:
			'Find, create and update issues and projects through Linear’s MCP server.',
		key: 'API key',
	},
	stripe: {
		name: 'Stripe',
		description:
			'Work with customers, payments and invoices through Stripe’s MCP server.',
		key: 'Restricted API key',
		key_hint:
			'Use a restricted key limited to what agents should be able to do.',
	},
	cloudflare: {
		name: 'Cloudflare',
		description:
			'Manage Workers, DNS and other resources through the Cloudflare API.',
		key: 'API token',
	},
	vercel: {
		name: 'Vercel',
		description:
			'Read projects and deployments through the Vercel API.',
		key: 'Access token',
	},
	tavily: {
		name: 'Tavily',
		description: 'Search the web and read pages.',
		key: 'API key',
	},
	brave: {
		name: 'Brave Search',
		description: 'Search the web.',
		key: 'API key',
	},
	kagi: {
		name: 'Kagi',
		description: 'Search the web.',
		key: 'API key',
	},
	firecrawl: {
		name: 'Firecrawl',
		description: 'Read web pages as text, and search the web.',
		key: 'API key',
	},
	exa: {
		name: 'Exa',
		description: 'Search the web and read pages.',
		key: 'API key',
	},
	linkup: {
		name: 'Linkup',
		description: 'Search the web.',
		key: 'API key',
	},
	context7: {
		name: 'Context7',
		description: 'Current library documentation for coding agents.',
	},
	deepwiki: {
		name: 'DeepWiki',
		description: 'Ask questions about public GitHub repositories.',
	},
	svelte: {
		name: 'Svelte',
		description:
			'Svelte and SvelteKit documentation and code checks.',
	},
	'cloudflare-docs': {
		name: 'Cloudflare Docs',
		description: 'Search the Cloudflare documentation.',
	},
	http: {
		name: 'HTTP API',
		description: 'Any service with an HTTP API and a key or token.',
	},
	mcp: {
		name: 'Remote MCP server',
		description: 'Any MCP server reachable over Streamable HTTP.',
	},
} as const satisfies Record<string, ServiceText>;
