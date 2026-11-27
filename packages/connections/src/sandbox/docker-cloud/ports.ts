import type { Request } from './api.ts';
import { failure, parsed, port_schema, type Remote } from './wire.ts';

/**
 * Makes a port of the sandbox reachable from outside and returns
 * Docker's address for it. A port already published gives the address
 * it has. Docker's sign-in does not guard the address: whoever has it
 * can open it, and it lasts until the sandbox is deleted.
 */
export async function publish_port(
	call: Request,
	remote: Remote,
	port: number,
) {
	let reply = await call('POST', `/v1/${remote.name}/ports`, {
		body: { port: { number: port, protocol: 'tcp' } },
	});

	// Published before, by an earlier try: read it.
	if (reply.status === 409)
		reply = await call('GET', `/v1/${remote.name}/ports/${port}`);

	const url = parsed(port_schema, reply.text)?.url;

	if (reply.status >= 300 || !url)
		throw failure(`publishing port ${port}`, reply);

	return url;
}
