import type { Cookies } from '@sveltejs/kit';

/**
 * The manifest flow's `state`, kept in a cookie between sending the
 * browser to GitHub and GitHub sending it back, for an hour: GitHub's
 * limit for finishing the flow.
 */
const state_cookie = 'werker_github_app_state';

const cookie_options = (secure: boolean) => ({
	path: '/admin/github-app',
	httpOnly: true,
	sameSite: 'lax' as const,
	secure,
	maxAge: 60 * 60,
});

export function keep_github_app_state(
	cookies: Cookies,
	state: string,
	secure: boolean,
) {
	cookies.set(state_cookie, state, cookie_options(secure));
}

/** Whether GitHub returned the kept state; the state is used up either way. */
export function take_github_app_state(
	cookies: Cookies,
	returned: string | null,
	secure: boolean,
): boolean {
	const kept = cookies.get(state_cookie);
	cookies.delete(state_cookie, cookie_options(secure));

	return !!kept && !!returned && kept === returned;
}
