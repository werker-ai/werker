/** What the sidebar, the palette and the graph need of a doc. */
export type DocLink = {
	readonly slug: string;
	readonly title: string;
};

export type Doc = DocLink & {
	/** The doc's first paragraph, cut to fit a description. */
	readonly description: string;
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
