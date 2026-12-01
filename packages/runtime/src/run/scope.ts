import type { Context } from '@earendil-works/chord';
import type { Db } from '@werkerai/db';
import type { Recorder } from './events.ts';

/** What every part of executing one claimed run is given. */
export type RunScope = {
	db: Db;
	/** The install's master key, to open connection secrets. */
	master_key: Buffer;
	/** Directory for each run's durable storage file. */
	runs_dir: string;
	/** Directory every project's files and history are kept under. */
	projects_dir: string;
	workspace_id: string;
	run_id: string;
	/** Which claim of the run this is; database writes are checked against it. */
	run_attempts: number;
	/** Cancelled when the run is stopped or another worker claims it. */
	context: Context;
	events: Recorder;
};
