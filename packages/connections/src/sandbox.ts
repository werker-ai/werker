import { daytona } from './sandbox-daytona.ts';
import { docker_cloud } from './sandbox-docker-cloud.ts';
import { docker_gvisor } from './sandbox-docker-gvisor.ts';
import type { SandboxAdapter } from './sandbox-types.ts';
import { secret_context } from './secrets.ts';

/**
 * What the instance's sandbox provider key is sealed under: it belongs
 * to the install, not to a tenant.
 */
export const sandbox_key_context = () =>
	secret_context('instance', 'sandbox-key');

/** Sandbox adapters by connection adapter name. */
export const sandbox_adapters = {
	'docker-gvisor': docker_gvisor,
	daytona,
	'docker-cloud': docker_cloud,
} satisfies Record<string, SandboxAdapter>;
