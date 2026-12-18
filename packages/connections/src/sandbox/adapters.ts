import { daytona } from './daytona.ts';
import { docker_cloud } from './docker-cloud/adapter.ts';
import { docker_gvisor } from './docker-gvisor/adapter.ts';
import { e2b } from './e2b.ts';
import type { SandboxAdapter } from './types.ts';
import { secret_context } from '../secrets/secrets.ts';

/**
 * What the instance's sandbox provider key is sealed under: it belongs
 * to the install, not to a workspace.
 */
export const sandbox_key_context = () =>
	secret_context('instance', 'sandbox-key');

/** Sandbox adapters by connection adapter name. */
export const sandbox_adapters = {
	'docker-gvisor': docker_gvisor,
	daytona,
	e2b,
	'docker-cloud': docker_cloud,
} satisfies Record<string, SandboxAdapter>;
