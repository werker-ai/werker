import {
	open_secret,
	secret_context,
	type Sandbox,
	type SandboxChange,
	type SandboxGrant,
} from '@werkerai/connections';
import {
	docker_cloud_size,
	type InstanceSettingsView,
} from '@werkerai/domain';
import { audit, sandbox_changed } from '../run/audit.ts';
import type { RunScope } from '../run/scope.ts';
import type { RunConnections } from '../run/setup/connections.ts';
import type { RunModel } from '../run/setup/load.ts';
import type {
	GitRoute,
	RuntimeConnection,
} from '../tools/service-tools.ts';
import { deferred_sandbox } from './deferred.ts';
import { sandbox_grant } from './grant.ts';
import type { SandboxTarget } from './host.ts';

/** A run's sandbox, and what having it changes for the rest of the run. */
export type RunSandbox = {
	/** Null when the instance has no sandbox host, or the run may not use shell. */
	sandbox: Sandbox | null;
	/** Whether the sandbox reaches the gateway, which holds its keys. */
	gateway_keys: boolean;
	/**
	 * How the sandbox reaches GitHub with Git: through the gateway, or
	 * with the provider adding the run's GitHub App token. Null: no Git.
	 */
	git: GitRoute | null;
	/**
	 * Replaces the sandbox's Git grants with ones for the workspace's
	 * GitHub connections as they are now, expiring 30 seconds later.
	 * Does nothing when the run was granted no Git access.
	 */
	refresh_git_grants: () => Promise<void>;
};

export const no_sandbox: RunSandbox = {
	sandbox: null,
	gateway_keys: false,
	git: null,
	refresh_git_grants: async () => {},
};

/**
 * What the sandbox is granted when it opens: the model's key, each
 * bound capability's key, and Git for the workspace's GitHub connections
 * when the run may use github_git.
 */
function first_grant(
	scope: RunScope,
	{ run, key }: RunModel,
	{ bindings, services, permits }: RunConnections,
) {
	const { master_key, workspace_id, run_id } = scope;

	return sandbox_grant(
		master_key,
		workspace_id,
		run_id,
		[
			{
				id: run.connection_id,
				adapter: run.adapter,
				base_url: run.base_url,
				key,
			},
			...bindings.flatMap((binding) =>
				binding.secret_id && binding.sealed
					? [
							{
								id: binding.connection_id,
								adapter: binding.adapter,
								base_url: binding.base_url,
								key: open_secret(
									master_key,
									binding.sealed,
									secret_context(workspace_id, binding.secret_id),
								),
							},
						]
					: [],
			),
		],
		permits('github_git')
			? services.filter(
					(connection) => connection.adapter === 'github',
				)
			: [],
	);
}

/**
 * The connections whose Git a provider-Git sandbox is granted: the
 * workspace's GitHub App connection, never a personal token, which would
 * otherwise be stored at the provider. None when there is more than
 * one: a sandbox holds one GitHub token, and `github_git` then says
 * so rather than guess.
 */
export function provider_git_connections(
	services: readonly RuntimeConnection[],
): RuntimeConnection[] {
	const apps = services.filter(
		(connection) =>
			connection.adapter === 'github' && connection.config.app,
	);

	return apps.length === 1 ? apps : [];
}

/** The workspace's connections a sandbox's Git grant is made from. */
const git_connections = (
	route: GitRoute,
	services: readonly RuntimeConnection[],
) =>
	route === 'provider'
		? provider_git_connections(services)
		: services.filter(
				(connection) => connection.adapter === 'github',
			);

/**
 * `RunSandbox.refresh_git_grants` for a sandbox granted Git access.
 * The keys of `initial` that are not Git grants are kept as they are.
 * One refresh at a time; none once the run is cancelled.
 */
function git_grant_refresh(
	scope: RunScope,
	sandbox: Sandbox,
	initial: SandboxGrant,
	load_services: RunConnections['load_services'],
	route: GitRoute,
) {
	const { context, master_key, workspace_id, run_id } = scope;

	const model_grants = Object.fromEntries(
		Object.entries(initial.connections).filter(
			([, connection]) => !connection.git,
		),
	);

	let refreshing = false;

	return async () => {
		if (refreshing || context.abortSignal?.aborted) return;
		refreshing = true;

		try {
			const expires_at = Date.now() + 30_000;
			const current = await load_services();

			if (context.abortSignal?.aborted) return;

			const next = sandbox_grant(
				master_key,
				workspace_id,
				run_id,
				[],
				git_connections(route, current),
				expires_at,
			);

			await sandbox.refresh_grant({
				token: initial.token,
				connections: { ...model_grants, ...next.connections },
			});
		} finally {
			refreshing = false;
		}
	};
}

/**
 * The image a run's sandbox starts from: known when the run starts,
 * or read on the sandbox's first use, for a run that has not planned
 * its work yet and so has not picked one.
 */
export type SandboxImageSource =
	| { known: string }
	| { read: () => Promise<string> };

/** How a run's sandbox reaches keys and Git, and its first grant. */
type RunAccess = Pick<RunSandbox, 'gateway_keys' | 'git'> & {
	grant: SandboxGrant | null;
};

/**
 * What a run's sandbox may use: with the gateway, the model's and
 * bound connections' keys and Git; on a sandbox whose provider adds
 * the GitHub token, Git and no other key; otherwise nothing.
 */
function run_access(
	scope: RunScope,
	target: SandboxTarget,
	network: InstanceSettingsView['sandbox_network'],
	model: RunModel,
	connections: RunConnections,
): RunAccess {
	if (network === 'gateway' && target.adapter.key_references)
		return {
			gateway_keys: true,
			git: 'gateway',
			grant: first_grant(scope, model, connections),
		};

	if (
		target.adapter.provider_git &&
		network !== 'none' &&
		connections.permits('github_git')
	)
		return {
			gateway_keys: false,
			git: 'provider',
			grant: sandbox_grant(
				scope.master_key,
				scope.workspace_id,
				scope.run_id,
				[],
				provider_git_connections(connections.services),
			),
		};

	return { gateway_keys: false, git: null, grant: null };
}

/** What the run's Activity says when its sandbox is ready. */
const sandbox_said: Partial<Record<SandboxChange, string>> = {
	created: 'Sandbox ready.',
	started: 'Sandbox started again.',
};

/**
 * shell@1: this run's own sandbox on the instance's sandbox host
 * (Admin → Sandboxes), created on its first command from `image`.
 * Nothing is awaited here, so the caller holds the sandbox as soon as
 * it exists.
 */
export function open_sandbox(
	scope: RunScope,
	target: SandboxTarget,
	settings: InstanceSettingsView,
	model: RunModel,
	connections: RunConnections,
	image: SandboxImageSource = { known: settings.sandbox_image },
): RunSandbox {
	const { run_id, workspace_id } = scope;
	const network = settings.sandbox_network;

	const { gateway_keys, git, grant } = run_access(
		scope,
		target,
		network,
		model,
		connections,
	);

	const open = (from: string) => {
		const limits = {
			cpus: settings.sandbox_cpus,
			memory_mb: settings.sandbox_memory_mb,
		};

		const size =
			settings.sandbox_adapter === 'docker-cloud'
				? docker_cloud_size(limits)
				: limits;

		const facts = {
			adapter: settings.sandbox_adapter,
			image: from,
			cpus: size.cpus,
			memory_mb: size.memory_mb,
			network,
		};

		// A change can be reported before `open` has returned the sandbox.
		let opened: Sandbox | null = null;

		opened = target.adapter.open({
			host: target.host,
			on_change: (change) => {
				audit(
					scope,
					sandbox_changed(
						change,
						run_id,
						opened?.name ?? run_id,
						facts,
					),
				);

				const said = sandbox_said[change];

				if (said) scope.events.record('sandbox', said);
			},
			run_id,
			workspace_id,
			settings: {
				image: from,
				...limits,
				pids_limit: settings.sandbox_pids_limit,
				network,
				allowed_hosts: settings.sandbox_allowed_hosts,
			},
			grant,
		});

		return opened;
	};

	const sandbox =
		'known' in image
			? open(image.known)
			: deferred_sandbox(
					run_id,
					image.read,
					open,
					settings.sandbox_image,
				);

	return {
		sandbox,
		gateway_keys,
		git,
		refresh_git_grants:
			grant && git && connections.permits('github_git')
				? git_grant_refresh(
						scope,
						sandbox,
						grant,
						connections.load_services,
						git,
					)
				: no_sandbox.refresh_git_grants,
	};
}
