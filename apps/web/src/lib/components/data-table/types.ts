import type { Component } from 'svelte';

export type SortValue = string | number | null;

export interface Column<Row> {
	key: string;
	label: string;
	/** Visually hidden header text, for an action column. */
	hide_label?: boolean;
	/**
	 * The value the column sorts by; without one it does not sort. A
	 * list paged by the server sorts there, by the column's key.
	 */
	sort?: (row: Row) => SortValue;
	/**
	 * The value the header filter offers; without one there is no
	 * filter. A list paged by the server offers the values it sends.
	 */
	filter?: (row: Row) => string | null;
	/** How a filter value reads, when it is not shown as it is stored. */
	filter_text?: (value: string) => string;
	/** The filter's name when it is not the column's, as Work mode on Location. */
	filter_label?: string;
	/** Header and cells: alignment and responsive hiding. */
	class?: string;
	/** Cells only. */
	cell_class?: string;
	/** A plain-text cell; without it the table's `cell` snippet renders. */
	text?: (row: Row) => string;
}

export type SortDirection = 'ascending' | 'descending';

/** One entry in a row's right-click menu and its "More" button. */
export interface RowAction {
	label: string;
	/** Shown before the label in menus and on a toolbar button. */
	icon?: Component;
	destructive?: boolean;
	disabled?: boolean;
	/** Asks before running, for actions that cannot be undone. */
	confirm?: { title: string; description: string; action: string };
	run?: () => void | Promise<void>;
	/** A submenu, in place of `run`. */
	items?: RowAction[];
}
