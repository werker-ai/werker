/**
 * Package boundaries, enforced by `pnpm check:boundaries`.
 *
 * Every package must appear here. `packages` lists the Werker
 * packages it may depend on and import; anything else is a violation.
 * Add a package by giving it a policy, and widen a policy only when the
 * dependency direction is intended.
 */
export type PackagePolicy = {
	/** Werker packages this one may depend on and import. */
	readonly packages: readonly string[];
	/** No Node built-ins outside tests: the code must run anywhere. */
	readonly runtime_agnostic?: boolean;
	/** Apps whose public exports it may import. No other app is an API. */
	readonly apps?: readonly string[];
};

export const package_policy = {
	// Repository tooling (tools/, root *.config.ts).
	werker: { packages: [] },

	// Shared vocabulary: types only, no dependencies.
	'@werkerai/domain': { packages: [], runtime_agnostic: true },
	// Deterministic decisions over domain values.
	'@werkerai/rules': {
		packages: ['@werkerai/domain'],
		runtime_agnostic: true,
	},
	// Postgres access, migrations and row-level security.
	'@werkerai/db': { packages: ['@werkerai/domain'] },
	// Provider adapters, secrets, capability bindings, tool registry.
	'@werkerai/connections': {
		packages: ['@werkerai/domain', '@werkerai/rules'],
	},
	// Sign-in, sessions, workspaces (organizations) and roles: Better Auth.
	'@werkerai/auth': {
		packages: ['@werkerai/domain', '@werkerai/db'],
	},
	// Use cases the apps call. Connections, to encrypt keys it stores.
	'@werkerai/core': {
		packages: [
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/db',
			'@werkerai/connections',
			'@werkerai/auth',
		],
	},
	// The run engine: queue claims, the Pi harness, workflows.
	'@werkerai/runtime': {
		packages: [
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/db',
			'@werkerai/connections',
		],
	},

	// Runs a script a model wrote, in a process of its own.
	'@werkerai/scripts': { packages: ['@werkerai/domain'] },

	// The theme, the logo and the shadcn-svelte primitives every web
	// app is built from. No Werker dependencies: it is only UI.
	'@werkerai/ui': { packages: [] },

	// Apps stay thin: they call use cases, or start the runtime. Rules
	// are pure, so the browser uses the same ones as the server.
	'@werkerai/app': {
		packages: [
			'@werkerai/core',
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/scripts',
			'@werkerai/ui',
		],
	},
	'@werkerai/worker': {
		packages: [
			'@werkerai/runtime',
			'@werkerai/core',
			'@werkerai/domain',
		],
	},
	// The published CLI. It talks to a Werker over HTTP, so the shared
	// types are all it takes.
	'@werkerai/cli': { packages: ['@werkerai/domain'] },
	// The public site: pages, the blog and its own waiting list. UI and
	// pure rules only, so it can never reach the database, sign-in or a
	// use case.
	'@werkerai/site': {
		packages: ['@werkerai/ui', '@werkerai/rules'],
	},
	// Plays the web app's real pages with made-up data, for the site to
	// run in an iframe. Nothing may import it.
	'@werkerai/reels': {
		packages: ['@werkerai/app', '@werkerai/domain', '@werkerai/ui'],
		apps: ['@werkerai/app'],
	},
} satisfies Record<string, PackagePolicy>;

/**
 * Third-party packages that belong to one layer. Only the listed
 * packages may depend on or import them; everyone else goes through
 * that layer's public API.
 */
export const external_owners: readonly {
	readonly package: string | RegExp;
	readonly owners: readonly string[];
	readonly reason: string;
}[] = [
	{
		package: 'pg',
		owners: ['@werkerai/db'],
		reason: 'database access goes through @werkerai/db',
	},
	{
		package: 'better-auth',
		owners: ['@werkerai/auth'],
		reason: 'authentication goes through @werkerai/auth',
	},
	{
		package: '@earendil-works/pi-ai',
		owners: ['@werkerai/connections'],
		reason:
			'model providers are reached through @werkerai/connections',
	},
	{
		package: 'citty',
		owners: ['@werkerai/cli'],
		reason: 'commands are in apps/cli',
	},
	{
		package: 'nodemailer',
		owners: ['@werkerai/connections'],
		reason: 'mail servers are reached through @werkerai/connections',
	},
	{
		package: 'e2b',
		owners: ['@werkerai/connections'],
		reason:
			'sandbox providers are reached through @werkerai/connections',
	},
	{
		package: '@daytona/sdk',
		owners: ['@werkerai/connections'],
		reason:
			'sandbox providers are reached through @werkerai/connections',
	},
	{
		package: '@earendil-works/pi-codemode',
		owners: ['@werkerai/runtime', '@werkerai/scripts'],
		reason: 'model-written code runs in runtime or scripts',
	},
	{
		package: 'tmcp',
		owners: ['@werkerai/app'],
		reason: 'the MCP server is a route of apps/app',
	},
	{
		package: /^@tmcp\//,
		owners: ['@werkerai/app'],
		reason: 'the MCP server is a route of apps/app',
	},
	{
		package: /^@earendil-works\//,
		owners: ['@werkerai/runtime'],
		reason: 'the Pi harness is contained in @werkerai/runtime',
	},
];

/**
 * Code copied from upstream projects and kept close to its source so
 * it can be compared and updated. The snake_case naming check skips
 * these directories; every other check still applies.
 */
export const vendored_paths: readonly string[] = [
	// UI primitives copied from shadcn-svelte
	'packages/ui/src/components/ui/',
	'packages/ui/src/hooks/',
	'packages/ui/src/highlighter.ts',
	// Oxlint rules copied from github.com/dmmulroy/anti-slop
	'tools/oxlint/anti-slop/',
];

/**
 * How long code may get before it has to be split. Existing code over
 * a limit is recorded in `tools/checks/size-baseline.json` and may
 * only shrink. Vendored code and test files are not measured.
 */
export const size_limits = {
	/** A function, or a top-level try, if, loop or block. */
	block_lines: 100,
	/** A `.ts` or `.js` file. */
	file_lines: 500,
	/** A Svelte component: script and markup together. */
	svelte_lines: 400,
} as const;

/**
 * How many files in one folder may share a first word
 * (`sandbox-types`, `sandbox-files`, ...) before they must become a
 * folder: this many is one too many.
 */
export const prefix_group_limit = 5;

/**
 * Files with no file-length limit, because they are one table of data
 * that is read as a list. Their functions are still measured.
 */
export const size_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'packages/domain/src/registry.ts',
		reason: 'the single list of every part the platform has',
	},
];

/** SQL (schema, migrations, seeds) lives only under this directory. */
export const sql_owner = 'packages/db/';

/**
 * Property names owned types must mirror from external contracts, so
 * the snake_case naming check allows them. Add a key only when an
 * external API requires it.
 */
export const external_property_names: ReadonlySet<string> = new Set([
	// A tool's result in MCP.
	'isError',
	// package.json manifest keys
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
	// Better Auth's member table
	'organizationId',
	'userId',
	'createdAt',
	// shadcn-svelte registry items (tools/shadcn/add.ts)
	'registryDependencies',
	// The Daytona SDK (packages/connections/src/sandbox/daytona.ts)
	'executeCommand',
	'exitCode',
	'envVars',
	'autoStopInterval',
	'networkBlockAll',
	'domainAllowList',
	'getSignedPreviewUrl',
	'nextCursor',
	// Docker's Sandboxes API (packages/connections/src/sandbox/docker-cloud/wire.ts,
	// sandbox/docker-cloud/sandboxes.ts)
	'allowNetworks',
	'denyNetworks',
	// Nodemailer's errors (packages/connections/src/email/smtp.ts)
	'responseCode',
	// pi-ai's image content (packages/runtime/src/workflow/types.ts)
	'mimeType',
]);
