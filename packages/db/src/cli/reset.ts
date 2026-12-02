import pg from 'pg';
import { local_owner_url } from '../client/client.ts';

// Dev only: drops the database and creates it empty, so `pnpm db:reset`
// can rebuild it from sql/ (the schema is one file while it keeps
// changing, and migrate applies each file once). Refuses any host but
// this machine.
const url = new URL(
	process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
);

if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
	throw new Error(`Refusing to reset a database on ${url.hostname}`);
}

const name = decodeURIComponent(url.pathname.slice(1));
const owner = decodeURIComponent(url.username);
const maintenance = new URL(url);

maintenance.pathname = '/postgres';

const client = new pg.Client({ connectionString: maintenance.href });

await client.connect();

try {
	const ident = (value: string) => `"${value.replaceAll('"', '""')}"`;
	// FORCE ends open connections, such as a running `pnpm dev`.
	await client.query(
		`DROP DATABASE IF EXISTS ${ident(name)} WITH (FORCE)`,
	);
	await client.query(
		`CREATE DATABASE ${ident(name)} OWNER ${ident(owner)}`,
	);
	console.log(`reset database ${name}`);
} finally {
	await client.end();
}
