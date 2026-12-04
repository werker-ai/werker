/**
 * The sandbox settings form as its inputs hold it, and the rules that
 * do not need the page: what the draft starts as, what is saved, what
 * switching provider changes, which key is saved and what the host
 * check says.
 */

import {
	attachment_count_limit,
	attachment_file_mb_limit,
	docker_cloud_size,
	docker_cloud_sizes,
	sandbox_adapter_names,
	sandbox_api_urls,
	type InstanceSettings,
	type InstanceSettingsView,
	type SandboxAdapterName,
} from '@werkerai/domain';

/**
 * Number inputs give a number, or null when empty (no limit); text
 * inputs give strings. Every number input can be emptied, whatever
 * the saved type.
 */
export type SandboxDraft = {
	sandbox_adapter: SandboxAdapterName;
	sandbox_host: string;
	sandbox_cpus: number | null;
	sandbox_memory_mb: number | null;
	sandbox_pids_limit: number | null;
	sandbox_max_running: number | null;
	worker_concurrency: number | null;
	default_workspace_run_limit: number | null;
	sandbox_stop_waiting: boolean;
	sandbox_network: InstanceSettings['sandbox_network'];
	sandbox_allowed_hosts: string;
	attachment_count: number | null;
	attachment_file_mb: number | null;
};

/** What the status badge says about the saved provider. */
export type HostStatus = 'off' | 'checking' | 'ok' | 'failed';

export function draft_from_saved(
	saved: InstanceSettings,
): SandboxDraft {
	return {
		sandbox_adapter: saved.sandbox_adapter,
		sandbox_host: saved.sandbox_host ?? '',
		sandbox_cpus: saved.sandbox_cpus,
		sandbox_memory_mb: saved.sandbox_memory_mb,
		sandbox_pids_limit: saved.sandbox_pids_limit,
		sandbox_max_running: saved.sandbox_max_running,
		worker_concurrency: saved.worker_concurrency,
		default_workspace_run_limit: saved.default_workspace_run_limit,
		sandbox_stop_waiting: saved.sandbox_stop_waiting,
		sandbox_network: saved.sandbox_network,
		sandbox_allowed_hosts: saved.sandbox_allowed_hosts.join('\n'),
		attachment_count: saved.attachment_count,
		attachment_file_mb: saved.attachment_file_mb,
	};
}

/** Whether the draft differs from the saved settings. */
export function draft_changed(
	draft: SandboxDraft,
	saved: InstanceSettings,
): boolean {
	return (
		JSON.stringify(draft) !== JSON.stringify(draft_from_saved(saved))
	);
}

// An emptied number input can also hold undefined.
const number_or_null = (value: number | null | undefined) =>
	value === null || value === undefined ? null : value;

/** What saving the draft sends. */
export function save_payload(draft: SandboxDraft) {
	return {
		worker_concurrency: draft.worker_concurrency ?? 1,
		default_workspace_run_limit: number_or_null(
			draft.default_workspace_run_limit,
		),
		sandbox_adapter: draft.sandbox_adapter,
		sandbox_host: draft.sandbox_host.trim() || null,
		sandbox_memory_mb: number_or_null(draft.sandbox_memory_mb),
		sandbox_cpus: number_or_null(draft.sandbox_cpus),
		sandbox_pids_limit: number_or_null(draft.sandbox_pids_limit),
		sandbox_max_running: number_or_null(draft.sandbox_max_running),
		sandbox_stop_waiting: draft.sandbox_stop_waiting,
		sandbox_network: draft.sandbox_network,
		sandbox_allowed_hosts: draft.sandbox_allowed_hosts.split('\n'),
		// Emptied, an attachment limit goes back to its default.
		attachment_count:
			draft.attachment_count ?? attachment_count_limit.default,
		attachment_file_mb:
			draft.attachment_file_mb ?? attachment_file_mb_limit.default,
	};
}

/** The Docker cloud size the draft's CPU and memory limits come to. */
export function draft_size(draft: SandboxDraft) {
	return docker_cloud_size({
		cpus: draft.sandbox_cpus ?? null,
		memory_mb: draft.sandbox_memory_mb ?? null,
	});
}

/** The draft with a Docker cloud size's limits; unchanged for an unknown size. */
export function with_size(
	draft: SandboxDraft,
	name: string,
): SandboxDraft {
	const chosen = docker_cloud_sizes.find((one) => one.name === name);

	if (!chosen) return draft;

	return {
		...draft,
		sandbox_cpus: chosen.cpus,
		sandbox_memory_mb: chosen.memory_mb,
	};
}

function network_after_switch(
	draft: SandboxDraft,
	saved: InstanceSettings,
	chosen: SandboxAdapterName,
): SandboxDraft['sandbox_network'] {
	// Hosted sandboxes start open, as their providers have them; a
	// Docker host cannot be.
	if (chosen === saved.sandbox_adapter) return saved.sandbox_network;

	if (sandbox_api_urls[chosen]) return 'open';

	return draft.sandbox_network === 'open'
		? 'none'
		: draft.sandbox_network;
}

/**
 * The draft after picking a provider, or null when the value is not a
 * provider or is the one already picked. A hosted provider has one
 * address, so choosing it fills the host in; going back to a Docker
 * host starts from an empty one.
 */
export function switch_adapter(
	draft: SandboxDraft,
	saved: InstanceSettings,
	value: string,
): SandboxDraft | null {
	const chosen = sandbox_adapter_names.find((name) => name === value);

	if (!chosen || chosen === draft.sandbox_adapter) return null;

	// Back on the saved provider, its saved address comes back too.
	const host =
		chosen === saved.sandbox_adapter
			? (saved.sandbox_host ?? '')
			: (sandbox_api_urls[chosen] ?? '');

	const next: SandboxDraft = {
		...draft,
		sandbox_adapter: chosen,
		sandbox_host: host,
		sandbox_network: network_after_switch(draft, saved, chosen),
	};

	// Docker sells fixed sizes: the limits become the one that fits.
	return chosen === 'docker-cloud'
		? with_size(next, draft_size(draft).name)
		: next;
}

/**
 * The key to save from what was typed, or null when it is not a whole
 * key. Docker's key is its ID and token together; Daytona's is one key.
 */
export function key_to_save(
	adapter: SandboxAdapterName,
	key: string,
	docker_id: string,
): string | null {
	const secret = key.trim();

	if (!secret) return null;

	if (adapter !== 'docker-cloud') return secret;

	const id = docker_id.trim();

	return id && !id.includes(':') ? `${id}:${secret}` : null;
}

/**
 * Whether the host check is of the saved host. The check is of another
 * host until workers check the new one.
 */
export function checked_current(
	settings: InstanceSettingsView,
): boolean {
	return (
		!!settings.sandbox_host &&
		settings.host_check.host === settings.sandbox_host
	);
}

export function host_status(
	settings: InstanceSettingsView,
): HostStatus {
	if (!settings.sandbox_host) return 'off';

	if (!checked_current(settings)) return 'checking';

	return settings.host_check.error ? 'failed' : 'ok';
}
