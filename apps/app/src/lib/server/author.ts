import { getRequestEvent } from '$app/server';
import type { ChangeAuthor } from '@werkerai/domain';

/**
 * The signed-in user of the current remote call, as the author of a
 * change to a saved definition: who a version is recorded against.
 */
export function author(): ChangeAuthor {
	const user = getRequestEvent().locals.user;

	return {
		source: 'user',
		actor_user_id: user?.id ?? null,
		actor_label: user?.email ?? null,
	};
}
