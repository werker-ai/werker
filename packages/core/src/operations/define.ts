import type {
	ApiKeyAccess,
	ChangeAuthor,
	Membership,
	Permission,
	RequestClient,
} from '@werkerai/domain';
import * as v from 'valibot';
import { has_permission } from '../access/access.ts';
import { record_action, type UserAction } from '../audit.ts';
import type { Database } from '../database.ts';

/**
 * What an operation does, for keys: `read` changes nothing, `write`
 * starts, changes or stops work, and `answer` answers what a run
 * stopped to ask.
 */
export type OperationKind = 'read' | 'write' | 'answer';

/** The person a request acts as, and how it reached Werker. */
export type Caller = {
	readonly user_id: string;
	readonly email: string;
	readonly membership: Membership;
	readonly client: RequestClient;
	/** The key it came with; absent for a signed-in session. */
	readonly key?: ApiKeyAccess & {
		readonly id: string;
		readonly start: string;
	};
};

/** What an operation runs in: who asked, and where things are kept. */
export type OperationScope = {
	readonly db: Database;
	/** Where projects are kept on disk. */
	readonly projects_dir: string;
	readonly caller: Caller;
};

/** What an operation's body is given. */
export type OperationContext = {
	readonly db: Database;
	readonly projects_dir: string;
	readonly workspace_id: string;
	readonly membership: Membership;
	/** Who a version of a saved definition is recorded against. */
	readonly author: ChangeAuthor;
	/** Refuses, as if absent, unless the caller's role holds it. */
	readonly require: (permission: Permission) => void;
	/** Records what was done, once it has been. */
	readonly audit: (action: UserAction) => Promise<void>;
};

export type OperationFailure =
	| 'not_found'
	| 'refused'
	| 'conflict'
	| 'invalid';

/** Why an operation was not done, in words for the person who asked. */
export class OperationError extends Error {
	readonly reason: OperationFailure;

	constructor(reason: OperationFailure, message: string) {
		super(message);
		this.name = 'OperationError';
		this.reason = reason;
	}
}

/**
 * One thing a person can do, whichever way they ask: the app, the HTTP
 * API, the CLI or MCP. Its input, permission and audit are here once.
 */
export type Operation<Input = unknown, Result = unknown> = {
	readonly name: string;
	readonly kind: OperationKind;
	/** What it does, in a sentence, for whoever has to choose it. */
	readonly summary: string;
	readonly input: v.GenericSchema;
	/** Checks the caller and the input, then does it. */
	call(scope: OperationScope, input: Input): Promise<Result>;
};

/** A missing permission reads as absent, so it reveals nothing. */
export const not_found = () =>
	new OperationError('not_found', 'Not found.');

/** The value a lookup or change gave back; refuses when there is none. */
export function found<T>(value: T | null | undefined | false) {
	if (!value) throw not_found();

	return value;
}

const key_allows = (
	{ key }: Caller,
	kind: OperationKind,
): boolean => {
	if (!key || kind === 'read') return true;

	return kind === 'write' ? key.can_write : key.can_answer;
};

function context_of(scope: OperationScope): OperationContext {
	const { db, projects_dir, caller } = scope;
	const { membership, key, client } = caller;
	const { workspace_id } = membership;

	return {
		db,
		projects_dir,
		workspace_id,
		membership,
		author: {
			source: 'user',
			actor_user_id: caller.user_id,
			actor_label: caller.email,
		},
		require: (permission) => {
			if (!has_permission(membership, permission)) throw not_found();
		},
		audit: (action) =>
			record_action(db, workspace_id, caller, {
				...action,
				entities: key
					? [
							...action.entities,
							{
								type: 'api_key',
								id: key.id,
								label: key.start,
								role: 'related',
							},
						]
					: action.entities,
				data:
					client === 'app'
						? (action.data ?? {})
						: { ...action.data, via: client },
			}),
	};
}

/**
 * Defines an operation. `permission` is the one every caller needs; an
 * operation whose permission depends on its input gives none and calls
 * `require` itself.
 */
export function define_operation<
	Schema extends v.GenericSchema,
	Result,
>(operation: {
	name: string;
	kind: OperationKind;
	summary: string;
	permission?: Permission;
	input: Schema;
	run: (
		context: OperationContext,
		input: v.InferOutput<Schema>,
	) => Promise<Result>;
}): Operation<v.InferInput<Schema>, Result> {
	const { name, kind, summary, permission, input, run } = operation;

	return {
		name,
		kind,
		summary,
		input,
		async call(scope, given) {
			if (!key_allows(scope.caller, kind))
				throw new OperationError(
					'refused',
					kind === 'answer'
						? 'This API key may not answer for you. Answer in Werker, or use a key that may.'
						: 'This API key only reads. Use one that can write.',
				);

			const context = context_of(scope);

			if (permission) context.require(permission);

			const parsed = v.safeParse(input, given);

			if (!parsed.success)
				throw new OperationError('invalid', problems(parsed.issues));

			return run(context, parsed.output);
		},
	};
}

const problems = (issues: readonly v.BaseIssue<unknown>[]) =>
	issues
		.map((issue) => {
			const path = v.getDotPath(issue);

			return path ? `${path}: ${issue.message}` : issue.message;
		})
		.join(' ');
