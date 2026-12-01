import {
	open_secret,
	sandbox_adapters,
	sandbox_key_context,
	type SandboxAdapter,
	type SandboxHost,
} from '@werkerai/connections';
import {
	project_preview_state,
	read_instance_settings,
	read_sandbox_key,
	record_audit_event,
	record_sandbox_host_check,
	run_is_live,
	sandbox_image_probe_running,
	type Db,
	type InstanceSettings,
} from '@werkerai/db';
import type { InstanceSettingsView } from '@werkerai/domain';
import { preview_sandbox_changed } from '../preview/audit.ts';
import { log } from '../run/events.ts';

/**
 * The workspace a probe's sandbox is labelled with: no workspace has this
 * ID, which is how the sweep tells a probe's sandbox from a run's.
 */
export const probe_workspace_id =
	'00000000-0000-0000-0000-000000000000';

/** Whether sandboxes of the instance's adapter can be given keys. */
export const sandbox_keys = (settings: InstanceSettings) =>
	sandbox_adapters[settings.sandbox_adapter].key_references;

/** Whether the adapter's provider adds the run's GitHub token itself. */
export const sandbox_provider_git = (settings: InstanceSettings) =>
	sandbox_adapters[settings.sandbox_adapter].provider_git;

/** The adapter every run's sandbox uses, and where its sandboxes run. */
export type SandboxTarget = {
	adapter: SandboxAdapter;
	host: SandboxHost;
};

/**
 * The adapter every run's sandbox uses and where its sandboxes run,
 * with the provider's API key opened when one is stored.
 */
export async function sandbox_target(
	db: Db,
	settings: InstanceSettingsView,
	master_key: Buffer,
): Promise<SandboxTarget> {
	const sealed = settings.sandbox_key_set
		? await read_sandbox_key(db)
		: null;

	return {
		adapter: sandbox_adapters[settings.sandbox_adapter],
		host: {
			base_url: settings.sandbox_host,
			key: sealed
				? open_secret(master_key, sealed, sandbox_key_context())
				: null,
		},
	};
}

/**
 * Removes sandboxes (and their grants) whose run is finished or gone:
 * ones a failed delete or a lost worker left behind. Runs that are
 * queued, running or waiting for input keep theirs, and so do an
 * image probe that is running and a project preview that has not
 * ended.
 */
export async function sweep_sandboxes(db: Db, master_key: Buffer) {
	try {
		const settings = await read_instance_settings(db);

		if (!settings.sandbox_host) return;

		const { adapter, host } = await sandbox_target(
			db,
			settings,
			master_key,
		);

		const { sandboxes } = await adapter.list(host);

		for (const left of sandboxes) {
			// An image probe's sandbox belongs to no run or workspace: it is
			// left while a probe is running, and removed without an audit
			// event when a lost worker left it behind.
			if (left.workspace_id === probe_workspace_id) {
				if (!(await sandbox_image_probe_running(db))) {
					await adapter.remove(host, left.run_id);
					log(left.run_id, 'swept a leftover image probe sandbox');
				}

				continue;
			}

			// A project preview's sandbox is labelled with the preview's
			// ID where a run's has its run's.
			const preview = await project_preview_state(
				db,
				left.workspace_id,
				left.run_id,
			);

			if (preview?.state === 'live') continue;

			if (preview) {
				await adapter.remove(host, left.run_id);
				log(left.run_id, 'swept a leftover preview sandbox');
				void record_audit_event(
					db,
					left.workspace_id,
					preview_sandbox_changed(
						'deleted',
						{ id: left.run_id, project_id: preview.project_id },
						{ sandbox: left.name, swept: true },
					),
				);

				continue;
			}

			if (await run_is_live(db, left.workspace_id, left.run_id))
				continue;
			await adapter.remove(host, left.run_id);
			log(left.run_id, 'swept a leftover sandbox');
			void record_audit_event(db, left.workspace_id, {
				action: 'sandbox.deleted',
				source: 'system',
				message: `A leftover sandbox of run ${left.run_id.slice(0, 8)} was swept.`,
				entities: [
					{
						type: 'sandbox',
						id: left.name,
						label: left.name,
						role: 'primary',
					},
					{
						type: 'run',
						id: left.run_id,
						label: left.run_id.slice(0, 8),
					},
				],
				data: { adapter: settings.sandbox_adapter, swept: true },
			});
		}
	} catch (error) {
		console.error(
			`sandbox sweep failed: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

/** The oldest check of the sandbox host's size that is kept. */
const host_check_max_age_ms = 10 * 60_000;

/**
 * Records that the sandbox host answers and, for a Docker host, its
 * CPUs and memory, for Admin → Sandboxes to size how many sandboxes
 * fit: when the host, adapter or key changed since the last check, or
 * that check is old.
 */
export async function check_sandbox_host(db: Db, master_key: Buffer) {
	const settings = await read_instance_settings(db);
	const host = settings.sandbox_host;
	const last = settings.host_check;

	if (!host) return;

	const age = last.checked_at
		? Date.now() - Date.parse(last.checked_at)
		: Infinity;

	if (last.host === host && age < host_check_max_age_ms) return;

	try {
		const target = await sandbox_target(db, settings, master_key);
		const info = await target.adapter.info(target.host);

		await record_sandbox_host_check(db, {
			host,
			...info,
			error: null,
		});
	} catch (error) {
		await record_sandbox_host_check(db, {
			host,
			cpus: null,
			memory_mb: null,
			error: error instanceof Error ? error.message : String(error),
		});
	}
}
