import type { JsonValue } from '@werkerai/domain';
import { until_aborted } from '../abort.ts';
import { write_chunk_bytes } from '../transfer.ts';
import type { ShellResult } from '../types.ts';
import type { Request } from './api.ts';
import {
	credential_schema,
	exec_schema,
	failure,
	headers_for,
	output_schema,
	parsed,
	process_schema,
	read,
	renew_before_ms,
	wait,
	type DockerCloudRequest,
	type Remote,
	type RequestInit,
} from './wire.ts';

/** A command's output is read this soon, then half as often each time. */
const first_poll_ms = 100;
const slowest_poll_ms = 2000;

/** Reads of a running command that may fail in a row before it does. */
const poll_failures = 5;

/** One call to a sandbox's own endpoint, where its commands and files are. */
export type Endpoint = (
	remote: Remote,
	path: string,
	method: 'GET' | 'POST',
	body?: JsonValue,
) => Promise<Response>;

const decode = (value: string) => Buffer.from(value, 'base64');

/**
 * One sandbox's own endpoint. Its short-lived token is kept here and
 * used until it is about to expire, or until `forget`. `api` gives the
 * call to Docker's API a new token is asked for with.
 */
export function sandbox_endpoint(
	request: DockerCloudRequest,
	api: () => Request,
) {
	let access: { token: string; expires_at: number } | undefined;

	/** A short-lived token for the sandbox's own endpoint. */
	const endpoint_token = async (remote: Remote, fresh = false) => {
		if (
			!fresh &&
			access &&
			access.expires_at - renew_before_ms > Date.now()
		)
			return access.token;

		const reply = await api()(
			'POST',
			`/v1/${remote.name}/endpoint-credentials`,
			{
				body: {
					permissions: ['sandboxesExec', 'sandboxesFilesRead'],
					ttl: '300s',
				},
			},
		);

		const credential = parsed(credential_schema, reply.text);

		if (reply.status !== 200 || !credential)
			throw failure('sandbox credential', reply);

		const expires = Date.parse(credential.expireTime ?? '');

		access = {
			token: credential.token,
			expires_at: Number.isNaN(expires)
				? Date.now() + 5 * 60_000
				: expires,
		};

		return access.token;
	};

	/** Calls the sandbox's own endpoint, renewing its token once. */
	const send: Endpoint = async (remote, path, method, body) => {
		const uri = remote.core?.endpoint?.uri?.replace(/\/$/, '');

		if (!uri)
			throw new Error(`sandbox has no endpoint: ${remote.name}`);

		const send_with = async (token: string) => {
			const init: RequestInit = {
				method,
				headers: headers_for(token, body !== undefined),
			};

			if (body !== undefined) init.body = JSON.stringify(body);

			return request(`${uri}${path}`, init);
		};

		const response = await send_with(await endpoint_token(remote));

		// Refused before anything ran: safe to send again.
		return response.status === 401
			? send_with(await endpoint_token(remote, true))
			: response;
	};

	return {
		send,
		/** The next call asks for a new token. */
		forget() {
			access = undefined;
		},
	};
}

/** Batch chunks in one exec, keeping each argument below Linux's argument limit. */
export async function upload(
	send: Endpoint,
	remote: Remote,
	path: string,
	content: Buffer,
) {
	for (let offset = 0; offset < content.length;) {
		const chunks: string[] = [];

		while (chunks.length < 12 && offset < content.length) {
			chunks.push(
				content
					.subarray(offset, offset + write_chunk_bytes)
					.toString('base64'),
			);
			offset += write_chunk_bytes;
		}

		const result = await exec(send, remote, [
			'sh',
			'-c',
			'p=$1; shift; printf %s "$@" | base64 -d >> "$p"',
			'sh',
			path,
			...chunks,
		]);

		if (result.exit_code !== 0)
			throw new Error('Sandbox upload failed.');
	}
}

/** Runs a short command in one request. */
export async function exec(
	send: Endpoint,
	remote: Remote,
	cmd: string[],
): Promise<ShellResult> {
	const reply = await read(
		await send(remote, '/v1/processes/exec', 'POST', { cmd }),
	);

	const result = parsed(exec_schema, reply.text);

	if (reply.status !== 200 || !result)
		throw failure('command', reply);

	return {
		stdout: decode(result.stdout).toString(),
		stderr: decode(result.stderr).toString(),
		exit_code: result.exitCode,
	};
}

/** Starts a command in /work; the name Docker gives its process. */
async function start_process(
	send: Endpoint,
	remote: Remote,
	command: { cmd: string[]; run_id: string },
) {
	const started = await read(
		await send(remote, '/v1/processes', 'POST', {
			cmd: command.cmd,
			env: { WERKER_RUN_ID: command.run_id },
			workingDir: '/work',
		}),
	);

	const process_name = parsed(process_schema, started.text)?.name;

	if (started.status >= 300 || !process_name)
		throw failure('command', started);

	return process_name;
}

/**
 * Starts a command and reads its output until it exits. One
 * request held open for the whole command fails after five
 * minutes, so a command of any length is polled instead.
 */
export async function run(
	send: Endpoint,
	remote: Remote,
	command: { cmd: string[]; run_id: string; signal?: AbortSignal },
): Promise<ShellResult> {
	const { signal } = command;

	signal?.throwIfAborted();

	const process_name = await start_process(send, remote, command);
	const stdout: Buffer[] = [];
	const stderr: Buffer[] = [];
	let from = '0';
	let delay = first_poll_ms;
	let failures = 0;

	for (;;) {
		if (signal?.aborted) {
			// Ends the command's shell; a process it left running
			// goes on until the sandbox is deleted.
			await send(remote, `/v1/${process_name}/signal`, 'POST', {
				signal: 'kill',
			}).catch(() => {});
			signal.throwIfAborted();
		}

		const page = await send(
			remote,
			`/v1/${process_name}/output?${new URLSearchParams({ resumeFrom: from })}`,
			'GET',
		)
			.then(read)
			.catch((cause: Error) => {
				// The command runs on whether or not one read of
				// it gets through.
				if (++failures > poll_failures) throw cause;

				return null;
			});

		if (page) {
			const output = parsed(output_schema, page.text);

			if (page.status !== 200 || !output)
				throw failure('command output', page);

			failures = 0;

			for (const chunk of output.chunks) {
				(chunk.stream === 'stderr' ? stderr : stdout).push(
					decode(chunk.data),
				);
			}

			if (output.nextResumeFrom !== undefined)
				from = String(output.nextResumeFrom);

			if (output.exited) {
				return {
					stdout: Buffer.concat(stdout).toString(),
					stderr: Buffer.concat(stderr).toString(),
					exit_code: output.exited.exitCode,
				};
			}
		}

		await until_aborted(wait(delay), signal).catch(() => {});
		delay = Math.min(delay * 2, slowest_poll_ms);
	}
}
