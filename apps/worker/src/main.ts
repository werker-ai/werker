import { connect_database } from '@werkerai/core';
import { start_worker } from '@werkerai/runtime';

const db = connect_database(process.env.WERKER_DATABASE_URL);
await start_worker(db, {
	runs_dir: new URL('../../../data/runs/', import.meta.url).pathname,
});
