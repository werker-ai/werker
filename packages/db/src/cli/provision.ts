import pg from 'pg';
import './migrate.ts';

const owner_url = process.env.WERKER_OWNER_DATABASE_URL;
const app_url = process.env.WERKER_DATABASE_URL;
const auth_url = process.env.WERKER_AUTH_DATABASE_URL;

if (!owner_url || !app_url || !auth_url) {
	throw new Error('Install database configuration is missing.');
}

const pool = new pg.Pool({ connectionString: owner_url });

try {
	// Replace development role passwords before either app process starts.
	for (const [role, url] of [
		['werker_app', app_url],
		['werker_auth', auth_url],
	]) {
		const password = decodeURIComponent(new URL(url).password);

		const result = await pool.query<{ statement: string }>(
			"SELECT format('ALTER ROLE %I PASSWORD %L', $1::text, $2::text) AS statement",
			[role, password],
		);

		await pool.query(result.rows[0].statement);
	}

	// A fresh Docker install uses this host. Do not overwrite an
	// operator's settings after their first account has been created.
	await pool.query(`
		UPDATE instance_settings
		SET sandbox_host = 'unix:///var/run/docker.sock'
		WHERE sandbox_host IS NULL
			AND NOT EXISTS (SELECT 1 FROM auth."user")
	`);
	console.log('Install database ready.');
} finally {
	await pool.end();
}
