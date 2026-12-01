import { docker_cloud_size } from '@werkerai/domain';
import {
	delete_attempts,
	sandbox_scope,
	scope_label,
	workspace_label,
} from '../scope.ts';
import type { SandboxChange, SandboxSettings } from '../types.ts';
import type { Request } from './api.ts';
import {
	failure,
	list_schema,
	parsed,
	policy_schema,
	remote_schema,
	wait,
	type Remote,
} from './wire.ts';

const scope = sandbox_scope(process.env.WERKER_SANDBOX_NAMESPACE);
const { prefix, run_label } = scope;
export const { sandbox_name } = scope;

/** Marks every sandbox of this install, so the sweep can list them. */

const create_timeout_ms = 600_000;
const settle_timeout_ms = 180_000;
const poll_ms = 1000;

/**
 * Docker ends a sandbox's session after 24 hours at most. It is then
 * stopped, keeping its files and memory at no charge, and starts again
 * on its next command.
 */
const session_seconds = 86_400;

/** The run a sandbox is for, and what to tell of its changes. */
type Run = {
	run_id: string;
	workspace_id: string;
	settings: SandboxSettings;
	on_change?: (change: SandboxChange) => void;
	/** The run's GitHub secret, attached when the sandbox is created. */
	git_access?: string | undefined;
};

/** A sandbox and the version Docker wants named to change it. */
async function get(call: Request, name: string) {
	const reply = await call('GET', `/v1/${name}`);

	if (reply.status === 404) return null;

	const remote = parsed(remote_schema, reply.text);

	if (reply.status !== 200 || !remote)
		throw failure('sandbox read', reply);

	return { remote, etag: reply.etag };
}

/** Every sandbox on the account, a page at a time. */
async function all(call: Request, filter?: string) {
	const found: Remote[] = [];
	let page = '';

	do {
		const query = new URLSearchParams({ pageSize: '100' });

		if (filter) query.set('filter', filter);

		if (page) query.set('pageToken', page);

		const reply = await call('GET', `/v1/sandboxes?${query}`);
		const body = parsed(list_schema, reply.text);

		if (reply.status !== 200 || !body)
			throw failure('sandbox list', reply);

		found.push(...body.sandboxes);
		page = body.nextPageToken;
	} while (page);

	return found;
}

/** Docker still lists a sandbox while it deletes it. */
const is_gone = (remote: Remote) =>
	remote.core?.status === 'deleting';

async function find(call: Request, run_id: string) {
	const name = sandbox_name(run_id);
	const listed = await all(call, `display_name=${name}`);

	return (
		listed.find(
			(remote) => remote.displayName === name && !is_gone(remote),
		) ?? null
	);
}

/** Waits until the sandbox is running or stopped, not on its way. */
async function settled(
	call: Request,
	remote: Remote,
	timeout_ms: number,
) {
	const until = Date.now() + timeout_ms;
	let current = remote;

	for (;;) {
		const status = current.core?.status;

		if (status === 'running' || status === 'stopped') return current;

		if (status === 'failed' || status === 'deleting')
			throw new Error(`sandbox ${status}: ${current.name}`);

		if (Date.now() > until)
			throw new Error(
				`sandbox still ${status ?? 'unknown'} after ${timeout_ms / 1000} s: ${current.name}`,
			);

		await wait(poll_ms);

		const next = await get(call, current.name);

		if (!next) throw new Error(`sandbox gone: ${current.name}`);
		current = next.remote;
	}
}

/**
 * Allowed sites hold only when the account denies everything else:
 * an account that allows every site lets a sandbox reach them all,
 * whatever its own policy allows.
 */
async function check_allowlist(call: Request) {
	const reply = await call('GET', '/v1/network-policies');
	const policy = parsed(policy_schema, reply.text);

	if (reply.status !== 200 || !policy)
		throw failure('network policy read', reply);

	const open = policy.effective?.allowNetworks.some(
		(rule) => rule.network === '**',
	);

	if (open)
		throw new Error(
			'The Docker account allows sandboxes to reach every site, so the allowed sites cannot be enforced. Run `sbx --cloud policy init deny-all` for the account, or set the sandbox network to none.',
		);
}

/**
 * Docker's inline policy: deny rules win over allow rules, and the
 * account's own policy applies too. `**` denied blocks everything.
 * `.example.com` (a site and its subdomains) is `example.com` and
 * `**.example.com` there.
 */
function network(
	settings: SandboxSettings,
):
	| { mode: 'denyAll'; denyNetworks: string[] }
	| { mode: 'denyAll'; allowNetworks: string[] }
	| null {
	// No policy of the sandbox's own: the Docker account's applies,
	// which allows every site unless the account was changed.
	if (settings.network === 'open') return null;

	if (settings.network === 'none' || !settings.allowed_hosts.length)
		return { mode: 'denyAll', denyNetworks: ['**'] };

	return {
		mode: 'denyAll',
		allowNetworks: settings.allowed_hosts.flatMap((host) =>
			host.startsWith('.') ? [host.slice(1), `**${host}`] : [host],
		),
	};
}

async function create(call: Request, run: Run) {
	const { run_id, workspace_id, settings } = run;
	const size = docker_cloud_size(settings);
	const policy = network(settings);

	const timeout = `${session_seconds}s`;

	const reply = await call('POST', '/v1/sandboxes', {
		body: {
			displayName: sandbox_name(run_id),
			imageRef: settings.image,
			resources: {
				cpus: size.cpus,
				memoryMib: size.memory_mb,
			},
			labels: {
				[scope_label]: prefix,
				[run_label]: run_id,
				[workspace_label]: workspace_id,
			},
			networkPolicies: policy ? [policy] : [],
			// Docker attaches stored secrets only when it creates the
			// sandbox; a new value still reaches it afterwards.
			features: run.git_access
				? {
						timeouts: { timeout, onTimeout: 'stop' },
						storedSecrets: { secrets: [run.git_access] },
					}
				: { timeouts: { timeout, onTimeout: 'stop' } },
		},
	});

	// Another claim of this run created it first.
	if (reply.status === 409) {
		const existing = await find(call, run_id);

		if (existing) return { remote: existing, created: false };
	}

	const remote = parsed(remote_schema, reply.text);

	if (reply.status >= 300 || !remote)
		throw failure('sandbox create', reply);

	return { remote, created: true };
}

async function start(call: Request, remote: Remote) {
	const current = await get(call, remote.name);

	const reply = await call('POST', `/v1/${remote.name}/start`, {
		body: {},
		if_match: current?.etag ?? null,
	});

	if (reply.status >= 300) throw failure('sandbox start', reply);

	// The reply is the sandbox as it starts: wait for that one.
	return settled(
		call,
		parsed(remote_schema, reply.text) ?? {
			...remote,
			core: { ...remote.core, status: 'starting' },
		},
		settle_timeout_ms,
	);
}

/**
 * The run's sandbox, running: found and started if it was stopped, or
 * created. Tells `on_change` of a start or a create of its own.
 */
export async function ensure_running(call: Request, run: Run) {
	const { run_id, settings, on_change } = run;

	if (settings.network === 'gateway' && settings.allowed_hosts.length)
		await check_allowlist(call);

	let remote = await find(call, run_id);

	if (remote) {
		remote = await settled(call, remote, settle_timeout_ms);

		if (remote.core?.status === 'stopped') {
			remote = await start(call, remote);
			on_change?.('started');
		}
	} else {
		const made = await create(call, run);

		// A first create pulls the image, which can take minutes.
		remote = await settled(call, made.remote, create_timeout_ms);

		if (made.created) on_change?.('created');
	}

	if (remote.core?.status !== 'running')
		throw new Error(`sandbox did not start: ${remote.name}`);

	return remote;
}

/** Stops the sandbox if it is running; says whether it stopped one. */
export async function stop_sandbox(call: Request, name: string) {
	const current = await get(call, name);

	if (!current || current.remote.core?.status !== 'running')
		return false;

	// Docker takes about half a minute to finish stopping; the
	// next command waits for that before starting it again.
	const reply = await call('POST', `/v1/${name}/stop`, {
		body: {},
		if_match: current.etag,
	});

	if (reply.status >= 300) throw failure('sandbox stop', reply);

	return true;
}

/** Deletes a run's sandbox; says whether there was one to delete. */
export async function remove_run(call: Request, run_id: string) {
	let last = '';

	for (let attempt = 1; attempt <= delete_attempts; attempt++) {
		try {
			const found = await find(call, run_id);

			if (!found) return false;

			const current = await get(call, found.name);

			if (!current || is_gone(current.remote)) return false;

			const reply = await call(
				'DELETE',
				`/v1/${found.name}?force=true`,
				{ if_match: current.etag },
			);

			if (reply.status === 404) return false;

			if (reply.status >= 300) throw failure('sandbox delete', reply);

			return true;
		} catch (cause) {
			last = cause instanceof Error ? cause.message : String(cause);
			await wait(attempt * 1000);
		}
	}

	throw new Error(
		`sandbox delete failed after ${delete_attempts} tries: ${last}`,
	);
}

/** The runs of this install with a sandbox on the account. */
export async function listed_runs(call: Request) {
	const sandboxes: {
		run_id: string;
		workspace_id: string;
		name: string;
	}[] = [];

	for (const remote of await all(call)) {
		const labels = remote.core?.labels ?? {};
		const run_id = labels[run_label];
		const workspace_id = labels[workspace_label];

		if (
			labels[scope_label] === prefix &&
			run_id &&
			workspace_id &&
			!is_gone(remote)
		)
			sandboxes.push({
				run_id,
				workspace_id,
				name: remote.displayName ?? remote.name,
			});
	}

	return sandboxes;
}
