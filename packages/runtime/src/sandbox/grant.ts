import {
	adapter_origin,
	type SandboxGrant,
} from '@werkerai/connections';
import { createHmac } from 'node:crypto';
import type { RuntimeConnection } from '../tools/service-tools.ts';

/**
 * The keys a run's sandbox may use through the gateway, by connection
 * reference. The token is derived from the master key and run ID, so a
 * restarted worker grants the same token the sandbox already holds.
 */
export function sandbox_grant(
	master_key: Buffer,
	workspace_id: string,
	run_id: string,
	connections: readonly {
		id: string;
		adapter: string;
		base_url: string | null;
		key: string;
	}[],
	github: readonly RuntimeConnection[] = [],
	expires_at = Date.now() + 30_000,
): SandboxGrant {
	const granted: SandboxGrant['connections'] = {};

	for (const connection of connections) {
		const origin = connection.base_url
			? new URL(connection.base_url).origin
			: adapter_origin(connection.adapter);

		if (origin)
			granted[connection.id] = { origin, key: connection.key };
	}

	for (const connection of github) {
		if (!connection.key) continue;
		granted[connection.id] = {
			origin: 'https://api.github.com',
			key: connection.key,
			git: {
				origin: 'https://github.com',
				repositories: connection.config.repositories ?? [],
				expires_at,
			},
		};
	}

	return {
		token: createHmac('sha256', master_key)
			.update(`werker.sandbox:${workspace_id}:${run_id}`)
			.digest('hex'),
		connections: granted,
	};
}
