import type { SandboxImage } from '@werkerai/domain';
import type { Db } from './client/client.ts';

/**
 * Where the instance's sandboxes run, as a probe is recorded against
 * it: the adapter and its host. Null when the instance has no sandbox
 * host, so nothing can be probed.
 */
const provider = `(SELECT sandbox_adapter || ' ' || sandbox_host
                   FROM instance_settings)`;

/**
 * The images a sandbox can start from, the default first. `contents`
 * is only what a probe found where sandboxes run now: an image probed
 * on another provider reads as not probed.
 */
export async function list_sandbox_images(
	db: Db,
): Promise<SandboxImage[]> {
	const { rows } = await db.query<SandboxImage>(
		`SELECT i.image,
		        i.image = s.sandbox_image AS is_default,
		        CASE WHEN i.probed_on = ${provider} THEN i.contents END
		          AS contents,
		        CASE WHEN i.probed_on = ${provider} THEN i.probed_at END
		          AS probed_at,
		        CASE WHEN i.probed_on = ${provider} THEN i.probe_error END
		          AS probe_error,
		        (s.sandbox_host IS NOT NULL
		         AND (i.probed_on IS DISTINCT FROM ${provider}
		              OR i.probe_requested_at IS NOT NULL)) AS probing
		 FROM sandbox_images i CROSS JOIN instance_settings s
		 ORDER BY (i.image = s.sandbox_image) DESC, i.added_at, i.image`,
	);

	return rows;
}

/**
 * Lists an image, or asks for a listed one to be probed again. The
 * web app checks the user is an instance admin first.
 */
export async function add_sandbox_image(db: Db, image: string) {
	await db.query('SELECT add_sandbox_image($1)', [image]);
}

/**
 * Takes an image off the list; false when it was not listed. Throws
 * for the default image.
 */
export async function remove_sandbox_image(db: Db, image: string) {
	const { rows } = await db.query<{ removed: boolean }>(
		'SELECT remove_sandbox_image($1) AS removed',
		[image],
	);

	return rows[0]?.removed ?? false;
}

/**
 * Takes the next image due a probe where sandboxes run now, so no
 * other worker probes it meanwhile. Null when none is due.
 */
export async function claim_sandbox_image_probe(
	db: Db,
	probed_on: string,
) {
	const { rows } = await db.query<{ image: string | null }>(
		'SELECT claim_sandbox_image_probe($1) AS image',
		[probed_on],
	);

	return rows[0]?.image ?? null;
}

/** Records what a worker's probe of an image found, or why it failed. */
export async function record_sandbox_image_probe(
	db: Db,
	probe: {
		image: string;
		/** The adapter and host it ran on. */
		probed_on: string;
		contents: string | null;
		error: string | null;
	},
) {
	await db.query(
		'SELECT record_sandbox_image_probe($1, $2, $3, $4)',
		[
			probe.image,
			probe.probed_on,
			probe.contents?.slice(0, 2000) ?? null,
			probe.error?.slice(0, 500) ?? null,
		],
	);
}

/** Whether a worker took a probe in the last 10 minutes and has not recorded it. */
export async function sandbox_image_probe_running(db: Db) {
	const { rows } = await db.query<{ running: boolean }>(
		`SELECT EXISTS (
		   SELECT 1 FROM sandbox_images
		   WHERE probe_started_at > now() - interval '10 minutes'
		 ) AS running`,
	);

	return rows[0]?.running ?? false;
}

/**
 * The image the run's plan picked for its sandbox: the run's own
 * plan, else that of the workflow or agent it runs, else the image
 * of the factory member whose turn it is. Null when none was picked.
 */
export function run_sandbox_image(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ image: string | null }>(
			`SELECT COALESCE(
			          r.plan->>'sandbox_image',
			          (SELECT w.plan->>'sandbox_image' FROM workflows w
			           WHERE w.id = r.workflow_id),
			          (SELECT a.plan->>'sandbox_image' FROM agents a
			           WHERE a.id = r.agent_id),
			          (SELECT m.sandbox_image
			           FROM factory_turns t
			           JOIN factory_members m
			             ON m.factory_id = t.factory_id
			            AND m.agent_id = t.agent_id
			           WHERE t.run_id = r.id)
			        ) AS image
			 FROM runs r WHERE r.id = $1`,
			[run_id],
		);

		return rows[0]?.image ?? null;
	});
}
