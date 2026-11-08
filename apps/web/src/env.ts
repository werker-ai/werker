import { defineEnvVars } from '@sveltejs/kit/env';

// Optional: the web app falls back to the local development database.
export const variables = defineEnvVars({
	WERKER_DATABASE_URL: {
		schema: (input) => input || undefined,
		description: 'Postgres URL for the restricted werker_app role.',
	},
	POSTGRES_PORT: {
		schema: (input) => input || '54329',
		description:
			'Local Postgres port used when WERKER_DATABASE_URL is unset.',
	},
});
