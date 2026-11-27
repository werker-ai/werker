import {
	write_sandbox_file,
	type Sandbox,
} from '@werkerai/connections';
import type { PreviewPlan } from '@werkerai/domain';
import { PreviewFailure } from './failure.ts';
import {
	found_node,
	node_check_command,
	preview_ports,
	proxy_launch_command,
	proxy_paths,
	proxy_script,
	type PreviewPorts,
} from './proxy.ts';
import {
	tail_command,
	wait_command,
	wait_outcome,
} from './scripts.ts';

/** The longest the proxy may take to listen once the project does. */
const proxy_timeout_seconds = 20;

/** Which port to publish: the proxy's when the sandbox has node. */
export async function choose_ports(
	sandbox: Sandbox,
	plan: PreviewPlan,
) {
	const checked = await sandbox.shell(node_check_command);

	return preview_ports(plan.port, found_node(checked.stdout));
}

/**
 * Starts the proxy in front of the project, once the project listens,
 * and waits until it listens too; throws with its last lines when it
 * does not. Nothing is started when no proxy is used.
 */
export async function start_proxy(
	sandbox: Sandbox,
	plan: PreviewPlan,
	ports: PreviewPorts,
	signal: AbortSignal,
) {
	if (ports.proxy === null) return;

	await write_sandbox_file(
		sandbox,
		proxy_paths.script,
		Buffer.from(proxy_script(plan.port, ports.proxy)),
	);
	await sandbox.shell(proxy_launch_command, signal);

	const waited = await sandbox.shell(
		wait_command(ports.proxy, proxy_timeout_seconds, proxy_paths.pid),
		signal,
	);

	if (wait_outcome(waited.stdout) === 'ready') return;

	const printed = await sandbox.shell(tail_command(proxy_paths.log));

	throw new PreviewFailure(
		`The project listens on port ${plan.port}, but the proxy in front of it did not start on port ${ports.proxy}.`,
		printed.stdout,
	);
}
