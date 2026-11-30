/** `$app/state`, set by the stage instead of by SvelteKit. */
class Page {
	url = $state.raw(new URL('/', location.origin));
	params = $state.raw<Record<string, string>>({});
	data = $state.raw<object>({});
	route = $state.raw<{ id: string | null }>({ id: null });
	status = 200;
	error = null;
	form = null;
	state = $state.raw({});
}

export const page = new Page();
export const navigating = { to: null, from: null, type: null };
export const updated = { current: false, check: async () => false };
