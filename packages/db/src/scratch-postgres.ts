import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

/**
 * A throwaway Postgres server in Docker, for the schema snapshot and
 * the Postgres tests. It is never the development database: it has its
 * own container, a random port on 127.0.0.1, and is removed on stop.
 * Same image as `compose.yaml` and `deploy/compose.yaml`.
 */
export const scratch_image = 'postgres:17';

const user = 'werker';
const password = 'werker';

export type ScratchPostgres = {
	/** The owner's URL for a database on this server. */
	url(database: string): string;
	/** Runs a command inside the container (psql, pg_dump). */
	exec(command: readonly string[], input?: string): string;
	stop(): void;
};

function docker(args: readonly string[], input?: string) {
	return execFileSync('docker', args, {
		encoding: 'utf8',
		input,
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['pipe', 'pipe', 'pipe'],
	});
}

function wait_until_ready(name: string) {
	const deadline = Date.now() + 60_000;

	for (;;) {
		try {
			// -h 127.0.0.1: ready over TCP, not only the init socket.
			docker([
				'exec',
				name,
				'pg_isready',
				'-q',
				'-h',
				'127.0.0.1',
				'-U',
				user,
			]);
			docker([
				'exec',
				name,
				'psql',
				'-q',
				'-h',
				'127.0.0.1',
				'-U',
				user,
				'-d',
				'postgres',
				'-c',
				'SELECT 1',
			]);

			return;
		} catch {
			if (Date.now() > deadline) {
				throw new Error(`${name} did not start within 60 s`);
			}

			Atomics.wait(
				new Int32Array(new SharedArrayBuffer(4)),
				0,
				0,
				250,
			);
		}
	}
}

/** Starts a server; call `stop` when done (also on failure). */
export function start_scratch_postgres(): ScratchPostgres {
	const name = `werker-scratch-${randomUUID().slice(0, 8)}`;

	docker([
		'run',
		'--detach',
		'--rm',
		'--name',
		name,
		'--env',
		`POSTGRES_USER=${user}`,
		'--env',
		`POSTGRES_PASSWORD=${password}`,
		'--env',
		'POSTGRES_DB=postgres',
		'--publish',
		'127.0.0.1::5432',
		scratch_image,
	]);

	const stop = () => {
		try {
			docker(['stop', name]);
		} catch {
			// Already gone.
		}
	};

	try {
		wait_until_ready(name);

		const port = docker(['port', name, '5432/tcp'])
			.trim()
			.split('\n')[0]!
			.split(':')
			.pop()!;

		return {
			url: (database) =>
				`postgres://${user}:${password}@127.0.0.1:${port}/${database}`,
			exec: (command, input) =>
				docker(
					[
						'exec',
						...(input === undefined ? [] : ['-i']),
						name,
						...command,
					],
					input,
				),
			stop,
		};
	} catch (cause) {
		stop();
		throw cause;
	}
}
