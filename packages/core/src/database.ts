import {
	create_db,
	local_app_url,
	tenant_id_by_name,
	type Db,
} from '@werkerai/db';

export type Database = Db;

/** Opens the app's database connection (restricted role). */
export function connect_database(url?: string): Database {
	return create_db(url || local_app_url(process.env.POSTGRES_PORT));
}

/** For operator scripts: a tenant ID from its name, or null. */
export function resolve_tenant(db: Database, name: string) {
	return tenant_id_by_name(db, name);
}
