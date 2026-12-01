import { IsMobile } from '@werkerai/ui/hooks/is-mobile';
import { emit } from '../kit/events.ts';
import { goto } from '../kit/navigation.ts';
import {
	between,
	camera_on,
	shows,
	whole_frame,
	type Camera,
} from './camera.ts';
import {
	mouse_down,
	mouse_up,
	page_box,
	page_panel,
	press_key,
	select_field,
	shown_element,
	side_panel,
} from './dom.ts';
import { mark_hover } from './marks.ts';
import { Pace } from './pace.ts';
import { needed_scroll } from './scroll.ts';

/** A selector, `text=Label`, or either behind `tab:`. */
export type Target = string;

const ease = (t: number) =>
	t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

export class Director {
	/** It comes in from under the middle of the frame. */
	cursor = $state({
		x: innerWidth / 2,
		y: innerHeight + 60,
		pressed: false,
	});
	card = $state<string | null>(null);
	/** The page has settled, and the script starts. */
	ready = false;
	/** The app is laid out as on a phone: it scrolls, and never zooms. */
	readonly phone = new IsMobile().current;
	#pace = new Pace(() => performance.now());
	/** Holds the script where it is, and lets it go on. */
	pause = () => this.#pace.hold();
	resume = () => this.#pace.go_on();
	/** What the site shows of the frame. */
	camera: Camera = whole_frame;
	/** What the camera is on, and where that was when it turned to it. */
	#looking: { el: Element; to: Camera } | null = null;
	/** The camera move under way, from where and since when. */
	#move = { from: whole_frame, start: 0, ms: 0 };
	/** A browser tab covering the frame, or null. */
	tab = $state<{
		title: string;
		address: string;
		src: string;
	} | null>(null);

	constructor() {
		this.#follow();
		// A link that opens a new tab opens none here: the script shows
		// the tab itself with `open_tab`.
		window.open = () => null;
		document.addEventListener(
			'click',
			(event) => {
				if (
					event.target instanceof Element &&
					event.target.closest('a[target="_blank"]')
				)
					event.preventDefault();
			},
			true,
		);
	}

	/** Covers the frame with a plain browser tab showing `src`. */
	async open_tab(title: string, address: string, src: string) {
		this.tab = { title, address, src };

		for (let tries = 0; tries < 100; tries++) {
			const frame_el = this.tab_frame();

			const ready =
				frame_el?.contentDocument?.readyState === 'complete' &&
				frame_el.contentDocument.body;

			if (ready) break;
			await this.wait(50);
		}

		await this.wait(500);
	}

	/** Takes the tab away again. */
	async close_tab() {
		this.tab = null;
		await this.wait(300);
	}

	tab_frame = () =>
		document.querySelector<HTMLIFrameElement>(
			'iframe[data-reel-tab]',
		);

	async wait(ms: number) {
		const end = this.#pace.now() + ms;

		for (;;) {
			await this.#pace.passing();
			const left = end - this.#pace.now();

			if (left <= 0) return;
			await new Promise((done) => setTimeout(done, left));
		}
	}

	/** Sends a server event to a page's EventSource. */
	emit = emit;

	go = (path: string) => goto(path);

	/** Calls `step` with 0..1, eased, once per frame. */
	async tween(
		ms: number,
		step: (at: number) => void | Promise<void>,
	) {
		const start = this.#pace.now();

		for (;;) {
			await this.#pace.passing();

			const at =
				ms > 0 ? Math.min(1, (this.#pace.now() - start) / ms) : 1;

			await step(ease(at));

			if (at === 1) return;
			await new Promise((done) => requestAnimationFrame(done));
		}
	}

	/**
	 * Waits for an element. A selector, or `text=Label` for the smallest
	 * visible element whose text is the label. Fails after 5 seconds, so
	 * a changed UI fails the reel. A `tab:` prefix looks inside the
	 * open tab: `tab:input`, `tab:text=Cancel booking`.
	 */
	async find(target: Target): Promise<Element> {
		const inside = target.startsWith('tab:');
		const query = inside ? target.slice(4) : target;

		for (let tries = 0; tries < 50; tries++) {
			const root = inside
				? this.tab_frame()?.contentDocument
				: document;

			const found = root && shown_element(query, root);

			if (found) return found;
			await this.wait(100);
		}

		throw new Error(`[reel] not found: ${target}`);
	}

	/** Moves the cursor to the middle of an element. */
	async move(target: Target, ms = 550) {
		const el = await this.find(target);
		await this.#bring(el);
		const from = { ...this.cursor };
		const aim = page_box(el);

		// Never click where the camera does not look.
		if (
			!shows(this.camera, {
				x: aim.x + aim.width / 2,
				y: aim.y + aim.height / 2,
			})
		)
			this.#look(null, ms);

		await this.tween(ms, (at) => {
			// Read each frame: the element may still be moving into place.
			const box = page_box(el);

			const to = {
				x: box.x + box.width / 2,
				y: box.y + box.height / 2,
			};

			this.cursor.x = from.x + (to.x - from.x) * at;
			this.cursor.y = from.y + (to.y - from.y) * at;
		});

		return el;
	}

	/** Moves to an element and clicks it. */
	async click(target: Target, ms = 550) {
		const el = await this.move(target, ms);
		await this.wait(120);
		this.cursor.pressed = true;
		mouse_down(el);
		await this.wait(90);
		this.cursor.pressed = false;
		mouse_up(el);

		await this.wait(160);
	}

	/** Types into whatever has focus. Click the field first. */
	async type(text: string, per_char = 28) {
		for (const key of text) {
			press_key(key);
			await this.wait(per_char);
		}
	}

	/** Selects what is in the field, so typing replaces it. */
	select = select_field;

	/** Presses one key, for example `Enter`. */
	async key(key: string) {
		press_key(key);
		await this.wait(80);
	}

	/** Scrolls the page until an element is just under its top bar. */
	async scroll_to(target: Target, ms = 700) {
		const el = await this.find(target);
		const page = page_panel(el);

		if (page)
			await this.#scroll(
				page.panel,
				'scrollTop',
				page.above - 24,
				ms,
			);
	}

	/** Scrolls the page only as far as an element needs to be seen. */
	async #bring(el: Element) {
		const page = page_panel(el);

		// In a dialog, a menu or a tab.
		if (!page) {
			el.scrollIntoView({ block: 'nearest' });

			return;
		}

		const by = needed_scroll(page.above, page.below);

		if (by) await this.#scroll(page.panel, 'scrollTop', by, 450);

		const side = side_panel(el);
		const across = side && needed_scroll(side.before, side.after);

		if (across)
			await this.#scroll(side.panel, 'scrollLeft', across, 450);
	}

	async #scroll(
		panel: Element,
		way: 'scrollTop' | 'scrollLeft',
		by: number,
		ms: number,
	) {
		const from = panel[way];

		await this.tween(ms, (at) => {
			panel[way] = from + by * at;
		});
	}

	/** Zooms on an element; on a phone, scrolls to it. */
	async zoom(target: Target, zoom = 1.6, ms = 700) {
		await this.zoom_to(await this.find(target), zoom, ms);
	}

	/** Zooms on an element the script already has. */
	async zoom_to(el: Element, zoom = 1.6, ms = 700) {
		if (this.phone) await this.#bring(el);
		else this.#look({ el, to: camera_on(page_box(el), zoom) }, ms);

		await this.wait(ms);
	}

	/** Back to the whole frame. */
	async wide(ms = 700) {
		this.#look(null, ms);
		await this.wait(ms);
	}

	#look(looking: { el: Element; to: Camera } | null, ms: number) {
		this.#looking = looking;
		this.#move = { from: this.camera, start: this.#pace.now(), ms };
	}

	/** Cuts to the whole frame: what it was on is gone. */
	#cut() {
		this.#look(null, 0);
		this.camera = whole_frame;
	}

	#follow = () => {
		// The page changed under the camera, or the element closed: pull
		// back while the page's own transition plays.
		if (this.#looking && !this.#looking.el.isConnected)
			this.#look(null, 380);

		const to = this.#looking?.to ?? whole_frame;
		const { from, start, ms } = this.#move;

		const at =
			ms > 0 ? Math.min(1, (this.#pace.now() - start) / ms) : 1;

		this.camera = between(from, to, ease(Math.max(0, at)));

		mark_hover(this.cursor.x, this.cursor.y);

		requestAnimationFrame(this.#follow);
	};

	/** A full-frame title, for one to four words. */
	async title(text: string, ms = 1100) {
		this.#cut();
		this.card = text;
		await this.wait(ms);
		this.card = null;
		await this.wait(250);
	}
}
