import {
	connect_database,
	read_master_key,
	start_scheduler,
} from '@werkerai/core';
import { start_worker } from '@werkerai/runtime';
import { projects_dir } from './projects-dir.ts';

/** A whole number from the environment, or null when unset. */
function whole_number(name: string) {
	const raw = process.env[name];

	if (!raw) return null;
	const value = Number(raw);

	if (!Number.isInteger(value) || value < 1) {
		throw new Error(`${name} must be a whole number above 0`);
	}

	return value;
}

const db = connect_database(process.env.WERKER_DATABASE_URL);

await start_worker(db, {
	runs_dir: new URL('../../../data/runs/', import.meta.url).pathname,
	// Shared with the web app, which reads projects from the same folder.
	projects_dir,
	master_key: read_master_key(process.env.WERKER_SECRET_KEY),
	// Optional override for this machine of the instance's
	// worker_concurrency setting (Admin → Sandboxes).
	concurrency: whole_number('WERKER_WORKER_CONCURRENCY'),
});

// Queues the runs of saved workflows and agents whose schedule is due.
// Every worker checks; each occurrence is claimed by one of them.
start_scheduler(db);
