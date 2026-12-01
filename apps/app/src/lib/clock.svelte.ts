import { createSubscriber } from 'svelte/reactivity';

let now = Date.now();

// One timer for every reader; it runs only while something on screen
// reads the clock.
const subscribe = createSubscriber((update) => {
	now = Date.now();

	const timer = setInterval(() => {
		now = Date.now();
		update();
	}, 1000);

	return () => clearInterval(timer);
});

/**
 * The current time, re-read every second by whatever reads it
 * reactively. For durations that count up on screen.
 */
export const clock = {
	get now() {
		subscribe();

		return now;
	},
};
