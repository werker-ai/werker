export type SortValue = string | number | null;

export interface Column<Row> {
	key: string;
	label: string;
	/** Visually hidden header text, for an action column. */
	hide_label?: boolean;
	/** The value the column sorts by; without one it does not sort. */
	sort?: (row: Row) => SortValue;
	/** The value the header filter offers; without one there is no filter. */
	filter?: (row: Row) => string | null;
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
	destructive?: boolean;
	disabled?: boolean;
	/** Asks before running, for actions that cannot be undone. */
	confirm?: { title: string; description: string; action: string };
	run?: () => void | Promise<void>;
	/** A submenu, in place of `run`. */
	items?: RowAction[];
}
