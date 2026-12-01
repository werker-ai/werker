import {
	api_client_header,
	api_version,
	api_version_header,
	type ApiFailure,
	type JsonValue,
} from '@werkerai/domain';
import { load_config, type Config } from './config.ts';
import { CliError, exit_codes, type ExitCode } from './failure.ts';

/** How long a request may take. Nothing it asks for waits on a run. */
const request_timeout_ms = 60_000;

const reason_codes = new Map<string, ExitCode>([
	['unauthorized', exit_codes.refused],
	['refused', exit_codes.refused],
	['invalid', exit_codes.usage],
]);

/** What an operation takes; the server checks it. */
export type OperationInput = {
	readonly [name: string]: JsonValue | undefined;
};

/** Refuses a server whose API is not the one this CLI was made for. */
function check_version(response: Response, url: string) {
	const version = response.headers.get(api_version_header);

	if (version === String(api_version)) return;

	if (!version)
		throw new CliError(
			`${url} did not answer as a Werker with an API. Check the address, or update that Werker.`,
		);

	throw new CliError(
		Number(version) > api_version
			? `${url} has a newer API (${version}) than this CLI (${api_version}). Update the CLI: pnpx @werkerai/cli@latest.`
			: `${url} has an older API (${version}) than this CLI (${api_version}). Update that Werker, or use an older CLI.`,
	);
}

async function failure_of(response: Response) {
	let failure: Partial<ApiFailure> = {};

	try {
		failure = await response.json();
	} catch {
		// Not JSON: the status says all there is to say.
	}

	return new CliError(
		failure.error?.message ?? `Werker answered ${response.status}.`,
		reason_codes.get(failure.error?.reason ?? '') ??
			exit_codes.failed,
	);
}

export class Client {
	readonly config: Config;

	constructor(config: Config) {
		this.config = config;
	}

	private async request(
		path: string,
		init: { method?: string; body?: string } = {},
	) {
		const { url, key } = this.config;
		let response: Response;

		try {
			response = await fetch(`${url}/api/v1${path}`, {
				...init,
				headers: {
					authorization: `Bearer ${key}`,
					[api_client_header]: 'cli',
					...(init.body && { 'content-type': 'application/json' }),
				},
				// Followed, a redirect could take the key elsewhere.
				redirect: 'error',
				signal: AbortSignal.timeout(request_timeout_ms),
			});
		} catch (cause) {
			throw new CliError(
				`Could not reach ${url}: ${reach_problem(cause)}.`,
			);
		}

		check_version(response, url);

		if (!response.ok) throw await failure_of(response);

		return response;
	}

	/** Runs an operation and gives back what it answered. */
	async call<Result>(
		operation: string,
		input: OperationInput = {},
	): Promise<Result> {
		const response = await this.request(
			`/${encodeURIComponent(operation)}`,
			{ method: 'POST', body: JSON.stringify(input) },
		);

		return response.json();
	}

	async get<Result>(path: string): Promise<Result> {
		return (await this.request(path)).json();
	}

	async download(path: string) {
		return new Uint8Array(
			await (await this.request(path)).arrayBuffer(),
		);
	}
}

function reach_problem(cause: unknown) {
	if (!(cause instanceof Error)) return String(cause);

	return cause.cause instanceof Error
		? cause.cause.message
		: cause.message;
}

export const connect = () => new Client(load_config());
