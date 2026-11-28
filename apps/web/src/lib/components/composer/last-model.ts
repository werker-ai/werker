// The model last picked on /new or New factory, kept in this browser so
// the next description starts on it. Storage can be unavailable, so it
// is optional; a model no longer offered is ignored.
const key = 'werker:last-model';

/** The kept model, when it is still one of those offered. */
export function last_model(offered: readonly { id: string }[]) {
	try {
		const id = localStorage.getItem(key);

		return offered.some((model) => model.id === id) ? id : null;
	} catch {
		return null;
	}
}

/** Keeps the picked model for the next visit. */
export function keep_model(id: string) {
	try {
		localStorage.setItem(key, id);
	} catch {
		// Not kept; the pick still holds for this visit.
	}
}
