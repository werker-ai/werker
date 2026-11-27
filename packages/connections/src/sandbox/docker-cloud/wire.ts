import * as v from 'valibot';

/** What the adapter reads of one Docker cloud sandbox. */
export const remote_schema = v.object({
	/** `sandboxes/<uid>`: what every path names it by. */
	name: v.string(),
	displayName: v.optional(v.string()),
	core: v.optional(
		v.object({
			status: v.optional(v.string()),
			labels: v.optional(v.record(v.string(), v.string())),
			endpoint: v.optional(v.object({ uri: v.optional(v.string()) })),
		}),
	),
});

export type Remote = v.InferOutput<typeof remote_schema>;

export const list_schema = v.object({
	sandboxes: v.optional(v.array(remote_schema), []),
	nextPageToken: v.optional(v.string(), ''),
});

const error_schema = v.object({ message: v.string() });

export const token_schema = v.object({ access_token: v.string() });
export const claims_schema = v.object({ exp: v.number() });

export const policy_schema = v.object({
	effective: v.optional(
		v.object({
			allowNetworks: v.optional(
				v.array(v.object({ network: v.string() })),
				[],
			),
		}),
	),
});

/** A port of a sandbox that Docker made reachable from outside. */
export const port_schema = v.object({
	number: v.optional(v.number()),
	url: v.optional(v.string()),
});

export const credential_schema = v.object({
	token: v.string(),
	expireTime: v.optional(v.string()),
});

/** Docker leaves a zero exit code and empty output out of a reply. */
export const exec_schema = v.object({
	stdout: v.optional(v.string(), ''),
	stderr: v.optional(v.string(), ''),
	exitCode: v.optional(v.number(), 0),
});

export const process_schema = v.object({ name: v.string() });

export const output_schema = v.object({
	chunks: v.optional(
		v.array(
			v.object({
				stream: v.optional(v.string()),
				data: v.optional(v.string(), ''),
			}),
		),
		[],
	),
	nextResumeFrom: v.optional(v.union([v.string(), v.number()])),
	exited: v.optional(
		v.object({ exitCode: v.optional(v.number(), 0) }),
	),
});

export type Reply = {
	status: number;
	etag: string | null;
	text: string;
};

type RequestHeaders = {
	authorization?: string;
	'content-type'?: string;
	'if-match'?: string;
};

export type RequestInit = {
	method: string;
	headers: RequestHeaders;
	body?: string;
};

/** The part of `fetch` the adapter uses. */
export type DockerCloudRequest = (
	url: string,
	init: RequestInit,
) => Promise<Response>;

/** Renew a token this long before Docker stops accepting it. */
export const renew_before_ms = 60_000;

export const wait = (ms: number) =>
	new Promise<void>((done) => setTimeout(done, ms));

export class DockerCloudError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = 'DockerCloudError';
		this.status = status;
	}
}

/** A reply's JSON as `schema` describes it; null when it is not that. */
export function parsed<Schema extends v.GenericSchema>(
	schema: Schema,
	text: string,
) {
	const result = v.safeParse(
		v.pipe(v.string(), v.parseJson(), schema),
		text,
	);

	return result.success ? result.output : null;
}

export function failure(what: string, reply: Reply) {
	const said =
		parsed(error_schema, reply.text)?.message ??
		`HTTP ${reply.status}`;

	return new DockerCloudError(
		reply.status,
		`${what} failed: ${said}`,
	);
}

export async function read(response: Response): Promise<Reply> {
	return {
		status: response.status,
		etag: response.headers.get('etag'),
		text: await response.text(),
	};
}

/** Headers for a call with this token, and a JSON body when there is one. */
export function headers_for(
	token: string,
	has_body: boolean,
): RequestHeaders {
	const authorization = `Bearer ${token}`;

	return has_body
		? { authorization, 'content-type': 'application/json' }
		: { authorization };
}
