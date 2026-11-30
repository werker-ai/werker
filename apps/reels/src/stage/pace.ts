/**
 * The time a script runs by, which can be held. `clock` is in
 * milliseconds and never goes back.
 */
export class Pace {
	#held_for = 0;
	#held_at: number | null = null;
	#waiting = Promise.withResolvers<void>();

	constructor(readonly clock: () => number) {
		this.#waiting.resolve();
	}

	now() {
		return (this.#held_at ?? this.clock()) - this.#held_for;
	}

	hold() {
		if (this.#held_at !== null) return;
		this.#held_at = this.clock();
		this.#waiting = Promise.withResolvers<void>();
	}

	go_on() {
		if (this.#held_at === null) return;
		this.#held_for += this.clock() - this.#held_at;
		this.#held_at = null;
		this.#waiting.resolve();
	}

	/** Resolves while time passes; waits while it is held. */
	passing() {
		return this.#waiting.promise;
	}
}
