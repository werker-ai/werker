import { defineEnvVars } from '@sveltejs/kit/env';

// Optional in development: the web app falls back to the local
// development database. WERKER_AUTH_SECRET is required in production.
export const variables = defineEnvVars({
	WERKER_DATABASE_URL: {
		schema: (input) => input || undefined,
		description: 'Postgres URL for the restricted werker_app role.',
	},
	WERKER_AUTH_DATABASE_URL: {
		schema: (input) => input || undefined,
		description:
			'Postgres URL for the werker_auth role, with search_path=auth.',
	},
	ORIGIN: {
		schema: (input) => input || undefined,
		description:
			"The app's public origin; also Better Auth's base URL.",
	},
	WERKER_AUTH_SECRET: {
		schema: (input) => input || undefined,
		description:
			'Secret that signs session cookies. Required in production.',
	},
	WERKER_SEAL_PUBLIC_KEY: {
		schema: (input) => input || undefined,
		description:
			'Public key that encrypts connection credentials; only the worker can decrypt them.',
	},
	WERKER_SECRET_KEY: {
		schema: (input) => input || undefined,
		description:
			'Development only: the master key, used to derive WERKER_SEAL_PUBLIC_KEY when that is unset. An install never gives it to the web app.',
	},
	WERKER_SETUP_CODE: {
		schema: (input) => input || undefined,
		description:
			'Install-generated code for creating the first administrator.',
	},
	WERKER_COUNTRY_HEADER: {
		schema: (input) => input?.trim().toLowerCase() || undefined,
		description:
			"Visitor analytics: the header a trusted proxy in front of the app sets to the visitor's country, such as cf-ipcountry behind Cloudflare. Unset: no country is recorded.",
	},
	WERKER_SITE_ORIGIN: {
		schema: (input) => input?.trim().replace(/\/+$/, '') || undefined,
		description:
			'Visitor analytics: the origin of the public site (apps/site), such as https://werker.cloud. Its pages may then report their page views to /api/visit. Unset: there is no such endpoint.',
	},
	WERKER_PROJECTS_DIR: {
		schema: (input) => input || undefined,
		description:
			'Folder the worker keeps projects in, which the web app reads. Unset: data/projects in the repository.',
	},
	POSTGRES_PORT: {
		schema: (input) => input || '54329',
		description:
			'Local Postgres port used when WERKER_DATABASE_URL is unset.',
	},
});
