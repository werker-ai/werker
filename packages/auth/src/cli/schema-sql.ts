import { create_auth_pool, local_auth_url } from '@werkerai/db';
import { getMigrations } from 'better-auth/db/migration';
import { auth_options } from '../auth.ts';

// Prints the SQL Better Auth needs for Werker's options, compared with
// the database's current `auth` schema. Paste it into
// packages/db/sql after changing auth options or upgrading Better Auth.
const pool = create_auth_pool(
	process.env.WERKER_AUTH_DATABASE_URL ??
		local_auth_url(process.env.POSTGRES_PORT),
);

try {
	const { compileMigrations: compile_migrations } =
		await getMigrations(
			auth_options({ pool, secret: undefined, base_url: undefined }),
		);

	console.log(await compile_migrations());
} finally {
	await pool.end();
}
