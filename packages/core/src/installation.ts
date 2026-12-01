import { add_user_to_workspace, type Auth } from '@werkerai/auth';
import {
	installation_has_users,
	with_installation_lock,
	type AuthPool,
} from '@werkerai/db';
import { timingSafeEqual } from 'node:crypto';

/** The install code is supplied by the operator, never by a public status query. */
export function installation_setup(
	auth: Auth,
	pool: AuthPool,
	setup_code: string | undefined,
) {
	return {
		pending: async () =>
			Boolean(setup_code) && !(await installation_has_users(pool)),
		complete: async (input: {
			code: string;
			email: string;
			password: string;
		}) => {
			const expected = Buffer.from(setup_code ?? '');
			const supplied = Buffer.from(input.code);

			if (
				!expected.length ||
				expected.length !== supplied.length ||
				!timingSafeEqual(expected, supplied)
			) {
				throw new TypeError('The setup code is not valid.');
			}

			return with_installation_lock(pool, async () => {
				if (await installation_has_users(pool)) {
					throw new TypeError(
						'Setup is already complete. Sign in instead.',
					);
				}

				return add_user_to_workspace(auth, {
					email: input.email,
					password: input.password,
					workspace_slug: 'workspace',
					role: 'owner',
				});
			});
		},
	};
}
