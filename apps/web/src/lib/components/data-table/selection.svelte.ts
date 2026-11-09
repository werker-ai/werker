import { SvelteSet } from 'svelte/reactivity';
import type { RowAction } from './types.js';

/** Which rows are checked, by key. */
export class RowSelection<Row> {
	#keys = new SvelteSet<string>();
	#key: (row: Row) => string;

	constructor(key: (row: Row) => string) {
		this.#key = key;
	}

	has = (row: Row) => this.#keys.has(this.#key(row));
	of = (rows: Row[]) => rows.filter(this.has);
	all = (rows: Row[]) => rows.length > 0 && rows.every(this.has);
	some = (rows: Row[]) => rows.some(this.has);
	clear = () => this.#keys.clear();

	set = (rows: Row[], on: boolean) => {
		for (const row of rows)
			if (on) this.#keys.add(this.#key(row));
			else this.#keys.delete(this.#key(row));
	};

	/** The same actions, each emptying the selection once it has run. */
	clearing = (actions: RowAction[]): RowAction[] =>
		actions.map((action) => ({
			...action,
			run: action.run
				? async () => {
						await action.run?.();
						this.clear();
					}
				: undefined,
			items: action.items && this.clearing(action.items),
		}));
}
