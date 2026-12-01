/**
 * A saved workflow or agent that creation found already does what a
 * request asks (classify@1, 0.7 or above), offered to run instead of
 * making something new (apps/site/src/content/docs/engineering/decision-models.md).
 */
export type SavedOffer = {
	readonly kind: 'workflow' | 'agent';
	readonly id: string;
	readonly name: string;
	/** What it does, as saved: a workflow's description, an agent's task. */
	readonly does: string;
	/** classify@1's probability that it does what was asked. */
	readonly probability: number;
};
