import { prefersReducedMotion } from 'svelte/motion';

type Place = {
	readonly route: { readonly id: string | null };
	readonly url: URL;
};

/** A navigation between two routes, as SvelteKit's onNavigate gives it. */
type RouteChange = {
	readonly from: Place | null;
	readonly to: Place | null;
	readonly complete: Promise<void>;
};

/**
 * - `creation`: describing the work, following its creation and opening
 *   what was made are one surface, whose parts move into each other.
 * - `page`: another page; the sidebar and the top bar stay.
 */
export type MotionKind = 'creation' | 'page';

const creating = /^\/\(app\)\/new(\/|$)/;
const made = /^\/\(app\)\/(runs|factories)\/\[id\]$/;

function within_creation(from: string, to: string) {
	if (from === to) return false;

	return (
		(creating.test(from) && creating.test(to)) ||
		(from === '/(app)/new/[id]' && made.test(to))
	);
}

/** What kind of change a navigation is; undefined for none to show. */
export function motion_kind(
	navigation: Pick<RouteChange, 'from' | 'to'>,
): MotionKind | undefined {
	const { from, to } = navigation;

	// Outside the app (sign-in, set-up) there is no frame to keep.
	if (
		!from?.route.id?.startsWith('/(app)') ||
		!to?.route.id?.startsWith('/(app)')
	)
		return undefined;

	if (within_creation(from.route.id, to.route.id)) return 'creation';

	// A tab or another parameter of the same page is not a move.
	return from.url.pathname === to.url.pathname ? undefined : 'page';
}

/** A page that loads slowly must not hold the screen still. */
const longest_wait_ms = 400;

const moved_name = 'item-name';

/** The name in the list row that opens `path`, if a list shows it. */
const row_name = (path: string) =>
	document.querySelector<HTMLElement>(
		`[data-opens="${CSS.escape(path)}"] [data-motion-name]`,
	);

const page_title = () =>
	document.querySelector<HTMLElement>('[data-motion-title]');

function mark(element: HTMLElement | null) {
	element?.style.setProperty('view-transition-name', moved_name);

	return () => element?.style.removeProperty('view-transition-name');
}

/**
 * The name that stays on screen between a list and an item: the row's
 * becomes the page's title, and back. Null for any other change.
 */
function shared_name(from: string, to: string) {
	if (to.startsWith(`${from}/`))
		return { before: row_name(to), after: page_title };

	if (from.startsWith(`${to}/`))
		return { before: page_title(), after: () => row_name(from) };

	return null;
}

let latest = 0;

/**
 * Shows a navigation as one view transition, where the browser has them
 * and motion is wanted. What moves is in routes/layout.css, by the
 * `data-motion` set here. Returns what onNavigate waits for before it
 * swaps the page.
 */
export function page_motion(
	navigation: RouteChange,
): Promise<void> | undefined {
	const kind = motion_kind(navigation);

	if (
		!kind ||
		prefersReducedMotion.current ||
		!document.startViewTransition
	)
		return undefined;

	const turn = ++latest;

	const name =
		kind === 'page' && navigation.from && navigation.to
			? shared_name(
					navigation.from.url.pathname,
					navigation.to.url.pathname,
				)
			: null;

	const unmark = [mark(name?.before ?? null)];

	document.documentElement.dataset.motion = kind;

	return new Promise((resolve) => {
		const shown = document.startViewTransition(async () => {
			resolve();
			await Promise.race([
				navigation.complete.catch(() => {}),
				new Promise((wake) => setTimeout(wake, longest_wait_ms)),
			]);

			// Two elements with one name would cancel the transition.
			for (const clear of unmark) clear();

			if (name) unmark.push(mark(name.after()));
		});

		// Skipped, such as by a second navigation: nothing to show.
		shown.ready.catch(() => {});
		void shown.finished
			.catch(() => {})
			.then(() => {
				for (const clear of unmark) clear();

				if (turn === latest)
					delete document.documentElement.dataset.motion;
			});
	});
}
