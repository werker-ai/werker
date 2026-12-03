import type { Id, Seq } from '@earendil-works/pi-durable';

// Pi Durable brands its ids and commit sequences at its storage
// boundary (ids.js `idFromNumber`, `seqFromNumber`), which it does not
// export. These are that boundary for the Postgres storage.

/** An id read from, or minted for, a run's durable state. */
export function stored_id<I extends Id<string>>(value: number): I {
	// SAFETY: Pi's ids are plain numbers under a type-only brand; this
	// storage hands back only ids Pi minted or stored.
	return value as I;
}

/** The seq of a commit of a run's durable state. */
export function stored_seq(value: number): Seq {
	// SAFETY: Pi's seqs are plain numbers under a type-only brand; this
	// storage numbers its commits as Pi's SqliteStorage does.
	return value as Seq;
}
