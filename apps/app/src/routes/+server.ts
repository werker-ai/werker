import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * The app has no page of its own at `/`: the public site is a separate
 * app (apps/site). A signed-in visitor goes to their dashboard, anyone
 * else to sign-in, which sends a new install on to setup.
 */
const get_start: RequestHandler = ({ locals }) => {
	redirect(303, locals.user ? '/dashboard' : '/sign-in');
};

export { get_start as GET };
