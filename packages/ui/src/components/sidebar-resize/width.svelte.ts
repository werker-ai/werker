/** A sidebar's width, in pixels, as its edge is dragged. */
export const sidebar_width_min = 192;
export const sidebar_width_max = 448;

const clamp = (px: number) =>
	Math.round(
		Math.min(sidebar_width_max, Math.max(sidebar_width_min, px)),
	);

/** Remembered in this browser, under the key it is given. */
export class SidebarWidth {
	/** Null keeps the sidebar's own width. */
	px = $state<number | null>(null);

	/** While dragging, the width follows the pointer with no transition. */
	resizing = $state(false);

	/** Goes on `Sidebar.Provider`, whose width it replaces. */
	style = $derived(
		this.px === null ? undefined : `--sidebar-width: ${this.px}px;`,
	);

	readonly #key: string;

	constructor(key: string) {
		this.#key = key;
	}

	/** Reads the remembered width; the server has none to read. */
	restore() {
		try {
			const stored = Number(localStorage.getItem(this.#key));

			if (stored > 0) this.px = clamp(stored);
		} catch {
			// Storage can be refused: the sidebar keeps its own width.
		}
	}

	set(px: number) {
		this.px = clamp(px);
	}

	/** Back to the sidebar's own width. */
	reset() {
		this.px = null;
	}

	save() {
		try {
			if (this.px === null) localStorage.removeItem(this.#key);
			else localStorage.setItem(this.#key, String(this.px));
		} catch {
			// The width still applies until the page is closed.
		}
	}
}
