/** Shared by every data table (components/data-table). */
export const table_copy = {
	search: (noun: string) => `Search ${noun}`,
	count: (shown: number, total: number, noun: string) =>
		shown === total
			? `${total} ${noun}`
			: `${shown} of ${total} ${noun}`,
	clear: 'Clear',
	select_all: (noun: string) => `Select all shown ${noun}`,
	select: (row: string) => `Select ${row}`,
	actions: 'Actions',
	details: 'Details',
	show_details: (row: string) => `Show what ${row} holds`,
	more_actions: 'More actions',
	no_match: (noun: string) => `No ${noun} match.`,
	chosen: 'chosen',
	show_all: 'Show all',
	not_stated: 'Not stated',
	updated: 'Last updated',
	selected: (count: number) => `${count} selected`,
	clear_selection: 'Clear selection',
	cancel: 'Cancel',
	rows_per_page: 'Rows per page',
	rows_shown: (
		first: number,
		last: number,
		total: number,
		noun: string,
	) => `${first}–${last} of ${total} ${noun}`,
	first_page: 'First page',
	previous_page: 'Previous page',
	next_page: 'Next page',
	last_page: 'Last page',
} as const;
