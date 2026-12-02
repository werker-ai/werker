import {
	active_trigger,
	apply_pick,
	filter_groups,
	step_index,
	type MenuGroup,
	type MenuOption,
	type Trigger,
	type TriggerKind,
} from '#lib/mentions/trigger-menu.js';
import { tick } from 'svelte';

type Options<Option extends MenuOption> = {
	/** Unique on the page: the list's and its options' element IDs start with it. */
	id: string;
	/** What `@` and `/` offer; a kind with no groups never opens. */
	groups: (kind: TriggerKind) => readonly MenuGroup<Option>[];
	/**
	 * Called with what was picked. Returns the text that replaces the
	 * trigger word; empty takes the word out of the message.
	 */
	pick: (option: Option, kind: TriggerKind) => string;
	/** Writes the composer's text. */
	write: (text: string) => void;
	/** The composer's text box. */
	element: () => HTMLTextAreaElement | null | undefined;
};

/**
 * The state of a composer's `@` and `/` menu. The text box keeps the
 * focus: it is given `props`, told of every change with `sync`, and
 * asks `keydown` first, which says whether the menu used the key.
 */
export class TriggerMenu<Option extends MenuOption = MenuOption> {
	readonly #options: Options<Option>;
	readonly list_id: string;

	#trigger = $state<Trigger | null>(null);
	#index = $state(0);
	/** Where the trigger was when Escape closed the menu. */
	#dismissed: number | null = null;

	constructor(options: Options<Option>) {
		this.#options = options;
		this.list_id = `${options.id}-menu`;
	}

	/** The groups to show for what was typed. */
	readonly groups = $derived.by(() =>
		this.#trigger
			? filter_groups(
					this.#options.groups(this.#trigger.kind),
					this.#trigger.query,
				)
			: [],
	);

	readonly #flat = $derived(
		this.groups.flatMap((group) => group.options),
	);

	readonly open = $derived(this.#flat.length > 0);

	/** Which of `@` and `/` opened it. */
	get kind() {
		return this.#trigger?.kind;
	}

	/** The highlighted option. */
	readonly active = $derived(this.#flat[this.#index]);

	option_id(option: MenuOption) {
		return `${this.list_id}-${option.id}`;
	}

	/**
	 * What the text box is while the menu is open: a combobox that owns
	 * the list. Closed, it is a plain text box.
	 */
	get props() {
		return this.open && this.active
			? ({
					role: 'combobox',
					'aria-expanded': true,
					'aria-haspopup': 'listbox',
					'aria-autocomplete': 'list',
					'aria-controls': this.list_id,
					'aria-activedescendant': this.option_id(this.active),
				} as const)
			: {};
	}

	/** Reads the text and caret again: after typing, a click or a caret key. */
	sync() {
		const element = this.#options.element();

		if (!element) return;

		const found = active_trigger(
			element.value,
			element.selectionStart,
			{
				mention: this.#options.groups('mention').length > 0,
				command: this.#options.groups('command').length > 0,
			},
		);

		if (!found) this.#dismissed = null;

		const next = found?.start === this.#dismissed ? null : found;
		const before = this.#trigger;

		if (
			next?.start !== before?.start ||
			next?.query !== before?.query
		)
			this.#index = 0;

		this.#trigger = next;

		// A list that opens below the edge of the window is brought in.
		if (next && !before)
			void tick().then(() =>
				document
					.getElementById(this.list_id)
					?.scrollIntoView({ block: 'nearest' }),
			);
	}

	/** Closes the menu and leaves the text as typed. */
	close() {
		this.#trigger = null;
	}

	highlight(option: MenuOption) {
		const at = this.#flat.findIndex((item) => item.id === option.id);

		if (at >= 0) this.#index = at;
	}

	/** Replaces the trigger word with what the option stands for. */
	pick(option: Option) {
		const element = this.#options.element();
		const trigger = this.#trigger;

		if (!element || !trigger) return;

		const picked = apply_pick(
			element.value,
			trigger,
			this.#options.pick(option, trigger.kind),
		);

		const place_caret = () => {
			element.focus();
			element.setSelectionRange(picked.caret, picked.caret);
		};

		this.#trigger = null;
		// The box is changed at once, so a key pressed before the page
		// catches up lands in the new text and is not lost.
		element.value = picked.text;
		place_caret();
		this.#options.write(picked.text);
		void tick().then(() => {
			// Unless more was typed meanwhile: then the caret is theirs.
			if (element.value === picked.text) place_caret();
		});
	}

	#move(delta: number) {
		this.#index = step_index(this.#index, delta, this.#flat.length);

		const option = this.#flat[this.#index];

		if (!option) return;

		void tick().then(() =>
			document
				.getElementById(this.option_id(option))
				?.scrollIntoView({ block: 'nearest' }),
		);
	}

	/**
	 * Gives the menu a key pressed in the text box. True when the menu
	 * used it: the composer then does nothing more with it, so Enter
	 * picks instead of sending. Never during IME composition.
	 */
	keydown(event: KeyboardEvent) {
		if (!this.open || event.isComposing) return false;

		const { key } = event;

		if (key === 'ArrowDown' || key === 'ArrowUp') {
			this.#move(key === 'ArrowDown' ? 1 : -1);
		} else if (key === 'Enter' || key === 'Tab') {
			if (this.active) this.pick(this.active);
		} else if (key === 'Escape') {
			this.#dismissed = this.#trigger?.start ?? null;
			this.#trigger = null;
			// A dialog or sheet around the composer stays open.
			event.stopPropagation();
		} else {
			return false;
		}

		event.preventDefault();

		return true;
	}
}
