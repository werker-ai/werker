import { local_owner_url } from '../client/client.ts';
import { apply_migrations } from '../migrations.ts';

const applied = await apply_migrations(
	process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
);

for (const name of applied) console.log(`applied ${name}`);
