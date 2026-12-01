import { db } from '#lib/server/db.js';
import { projects_dir } from '#lib/server/projects.js';
import { getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import {
	OperationError,
	type Operation,
	type OperationFailure,
	type OperationScope,
} from '@werkerai/core';

/** The HTTP status each failure answers with. */
export const failure_status = {
	not_found: 404,
	refused: 403,
	conflict: 409,
	invalid: 400,
} as const satisfies Record<OperationFailure, number>;

/** What the signed-in member's operations run in; a 404 without one. */
function session_scope(): OperationScope {
	const user = getRequestEvent().locals.user;

	if (!user?.membership) error(404, 'Not found');

	return {
		db,
		projects_dir,
		caller: {
			user_id: user.id,
			email: user.email,
			membership: user.membership,
			client: 'app',
		},
	};
}

/**
 * Runs an operation for the signed-in member, whose role, input and
 * audit it looks after. A use case's TypeError is the caller's mistake.
 */
export async function run<Input, Result>(
	operation: Operation<Input, Result>,
	input: Input,
): Promise<Result> {
	try {
		return await operation.call(session_scope(), input);
	} catch (failure) {
		if (failure instanceof OperationError)
			error(failure_status[failure.reason], failure.message);

		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}
}

/**
 * `run` for a form: what the person can put right becomes a validation
 * issue, so the form keeps what was entered.
 */
export async function run_form<Input, Result>(
	operation: Operation<Input, Result>,
	input: Input,
): Promise<Result> {
	try {
		return await operation.call(session_scope(), input);
	} catch (failure) {
		if (
			failure instanceof OperationError &&
			failure.reason === 'not_found'
		)
			error(404, 'Not found');

		if (
			failure instanceof OperationError ||
			failure instanceof TypeError
		)
			invalid(failure.message);
		throw failure;
	}
}
