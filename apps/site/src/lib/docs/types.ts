/** What the sidebar, the palette and the graph need of a doc. */
export type DocLink = {
	readonly slug: string;
	readonly title: string;
	/** Other names it may be looked for by. */
	readonly aliases: readonly string[];
};

/** Docs under one heading of the sidebar. */
export type DocGroup = {
	readonly title: string;
	readonly docs: readonly DocLink[];
};

export type DocHeading = {
	readonly id: string;
	readonly text: string;
	readonly depth: number;
};

/** A link from one doc to another, by slug. */
export type DocEdge = {
	readonly source: string;
	readonly target: string;
};
