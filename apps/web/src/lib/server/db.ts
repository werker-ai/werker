import { POSTGRES_PORT, WERKER_DATABASE_URL } from '$app/env/private';
import { connect_database, resolve_dev_tenant } from '@werkerai/core';
import { error } from '@sveltejs/kit';

export const db = connect_database(
	WERKER_DATABASE_URL ??
		`postgres://werker_app:werker_app@127.0.0.1:${POSTGRES_PORT}/werker`,
);

// adapter-node emits this on SIGTERM/SIGINT; open connections would
// otherwise keep the process alive.
process.once(
	'sveltekit:shutdown',
	() => void db.close().catch(() => {}),
);

/** Spike stand-in for sign-in: the tenant comes from `?tenant=` by name. */
export async function dev_tenant(url: URL): Promise<string> {
	const name = url.searchParams.get('tenant') ?? 'tenant-a';
	const id = await resolve_dev_tenant(db, name);
	if (!id) error(404, 'Not found');
	return id;
}
