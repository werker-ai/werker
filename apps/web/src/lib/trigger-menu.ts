/**
 * The menu a composer opens on `@` (things to use or address) and on
 * `/` (commands): where the caret has to be, what is offered for
 * what was typed, and what the text becomes when one is picked. The
 * component that shows it is components/trigger-menu/.
 */

export type TriggerKind = 'mention' | 'command';

/** The word being typed that opened the menu. */
export type Trigger = {
	kind: TriggerKind;
	/** Where its `@` or `/` is in the text. */
	start: number;
	/** Where the word ends, at or after the caret. */
	end: number;
	/** What was typed after the `@` or `/`, up to the caret. */
	query: string;
};

export type MenuOption = {
	/** Unique in the menu. */
	id: string;
	label: string;
	/** What is typed to reach it, without the `@` or `/`. */
	handle: string;
	/** A few words shown beside the label. */
	hint?: string;
};

export type MenuGroup<Option extends MenuOption = MenuOption> = {
	heading: string;
	options: readonly Option[];
};

/** The most options a menu shows; typing more narrows it. */
export const menu_option_limit = 40;

const word = /[\p{L}\p{N}_-]/u;
const signs = { '@': 'mention', '/': 'command' } as const;

/**
 * The trigger word the caret is in or just after, or null. `@` opens
 * a mention at the start of a word; `/` opens a command only at the
 * start of the message. `allow` says which the composer has.
 */
export function active_trigger(
	text: string,
	caret: number,
	allow: Readonly<Record<TriggerKind, boolean>>,
): Trigger | null {
	let start = caret;

	while (start > 0 && word.test(text[start - 1] ?? '')) start--;

	const sign = text[start - 1];

	if (sign !== '@' && sign !== '/') return null;

	const kind = signs[sign];
	const before = text.slice(0, start - 1);

	const placed =
		kind === 'command'
			? before.trim() === ''
			: before === '' || /[\s(]$/.test(before);

	if (!allow[kind] || !placed) return null;

	let end = caret;

	while (end < text.length && word.test(text[end] ?? '')) end++;

	return {
		kind,
		start: start - 1,
		end,
		query: text.slice(start, caret),
	};
}

/** How well an option matches what was typed: lower is better, -1 not at all. */
function rank(option: MenuOption, query: string) {
	const handle = option.handle.toLowerCase();
	const label = option.label.toLowerCase();

	if (handle.startsWith(query) || label.startsWith(query)) return 0;

	return handle.includes(query) || label.includes(query) ? 1 : -1;
}

/**
 * The groups with only the options that match what was typed, the
 * ones that start with it first; a group with none is left out. At
 * most `menu_option_limit` are kept, counted across the groups.
 */
export function filter_groups<Option extends MenuOption>(
	groups: readonly MenuGroup<Option>[],
	query: string,
): MenuGroup<Option>[] {
	const typed = query.trim().toLowerCase();
	let left = menu_option_limit;

	return groups.flatMap((group) => {
		const ranked = group.options
			.map((option) => ({ option, rank: rank(option, typed) }))
			.filter((item) => item.rank >= 0)
			.toSorted((a, b) => a.rank - b.rank)
			.slice(0, left)
			.map((item) => item.option);

		left -= ranked.length;

		return ranked.length
			? [{ heading: group.heading, options: ranked }]
			: [];
	});
}

/** The option `delta` places from `index` among `count`, wrapping round. */
export function step_index(
	index: number,
	delta: number,
	count: number,
) {
	return count ? (index + delta + count) % count : 0;
}

/**
 * The text once the trigger word is replaced by `insert`, and where
 * the caret goes. A word that is inserted is followed by one space.
 * An empty `insert` takes the word out with the space after it: a
 * command is not part of the message.
 */
export function apply_pick(
	text: string,
	trigger: Pick<Trigger, 'start' | 'end'>,
	insert: string,
) {
	const before = text.slice(0, trigger.start);
	const after = text.slice(trigger.end);

	if (!insert) {
		return {
			text: before + after.replace(/^[^\S\n]+/, ''),
			caret: before.length,
		};
	}

	const spaced = /^\s/.test(after) ? after : ` ${after}`;

	return {
		text: before + insert + spaced,
		caret: before.length + insert.length + 1,
	};
}
