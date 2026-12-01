import type { Sandbox, ShellResult } from '@werkerai/connections';
import {
	claim_sandbox_image_probe,
	read_instance_settings,
	record_sandbox_image_probe,
	type Db,
} from '@werkerai/db';
import {
	sandbox_api_urls,
	type InstanceSettingsView,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import {
	probe_workspace_id,
	sandbox_target,
	type SandboxTarget,
} from './host.ts';
import {
	contents_line,
	probe_script,
	read_probe,
} from './probe-script.ts';

/** The longest a probe waits for its one command. */
const probe_timeout_ms = 5 * 60_000;

/**
 * Where sandboxes run now, as a probe is recorded against it: an
 * image is probed again when the adapter or host changes.
 */
export const probed_on = (
	settings: Pick<
		InstanceSettingsView,
		'sandbox_adapter' | 'sandbox_host'
	>,
) => `${settings.sandbox_adapter} ${settings.sandbox_host}`;

/** Why a probe's command did not give contents, from what it printed. */
function shell_failure(result: ShellResult) {
	const said = (result.stderr || result.stdout).trim().slice(-300);

	return `The probe did not finish in the image (exit ${result.exit_code})${said ? `: ${said}` : '.'}`;
}

/**
 * Starts a sandbox from `image` with no network, runs the probe in
 * it and deletes it. Returns the one line of what it found; throws
 * when the image cannot be started or cannot run the probe.
 */
export async function probe_image(
	target: SandboxTarget,
	settings: InstanceSettingsView,
	image: string,
): Promise<string> {
	let sandbox: Sandbox | undefined;

	try {
		sandbox = target.adapter.open({
			host: target.host,
			run_id: randomUUID(),
			workspace_id: probe_workspace_id,
			settings: {
				image,
				memory_mb: settings.sandbox_memory_mb,
				cpus: settings.sandbox_cpus,
				pids_limit: settings.sandbox_pids_limit,
				// A probe only reads what is installed.
				network: 'none',
				allowed_hosts: [],
			},
			grant: null,
		});

		const result = await sandbox.shell(
			probe_script,
			AbortSignal.timeout(probe_timeout_ms),
		);

		const found = read_probe(result.stdout);

		if (!found) throw new Error(shell_failure(result));

		return contents_line(found);
	} finally {
		await sandbox?.destroy().catch(() => {});
	}
}

/**
 * Whether images can be probed now: there is a sandbox host and,
 * for a hosted provider, its key is saved. Without the key a probe
 * could only fail, and say nothing about the image.
 */
export function can_probe(
	settings: Pick<
		InstanceSettingsView,
		'sandbox_adapter' | 'sandbox_host' | 'sandbox_key_set'
	>,
) {
	return (
		!!settings.sandbox_host &&
		(sandbox_api_urls[settings.sandbox_adapter] === null ||
			settings.sandbox_key_set)
	);
}

/**
 * Probes each image that is due one where sandboxes run now, one at
 * a time, and records what it found or why it failed. An image is
 * due when it was never probed on this provider or a probe was asked
 * for (Admin → Sandboxes).
 *
 * The settings and the provider's key are read again for every
 * image: a provider or key changed while one image was being probed
 * is used for the next, without the worker being restarted.
 */
export async function probe_sandbox_images(
	db: Db,
	master_key: Buffer,
) {
	for (;;) {
		const settings = await read_instance_settings(db);

		if (!can_probe(settings)) return;

		const on = probed_on(settings);
		const image = await claim_sandbox_image_probe(db, on);

		if (!image) return;

		try {
			const target = await sandbox_target(db, settings, master_key);
			const contents = await probe_image(target, settings, image);

			await record_sandbox_image_probe(db, {
				image,
				probed_on: on,
				contents,
				error: null,
			});
			console.log(`probed sandbox image ${image}: ${contents}`);
		} catch (cause) {
			const error =
				cause instanceof Error ? cause.message : String(cause);

			await record_sandbox_image_probe(db, {
				image,
				probed_on: on,
				contents: null,
				error,
			});
			console.error(`sandbox image ${image} probe failed: ${error}`);
		}
	}
}
