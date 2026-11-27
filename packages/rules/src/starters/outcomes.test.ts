import { expect, test } from 'vitest';
import {
	starter_outcomes,
	starter_outcomes_minimum,
} from './outcomes.ts';

test('figures over ended requests, enough from the minimum', () => {
	expect(
		starter_outcomes({
			factories: 2,
			finished: 4,
			done: 3,
			cost_typical: 0.12,
			complete: true,
		}),
	).toEqual({
		factories: 2,
		finished: 4,
		done: 3,
		succeeded: 0.75,
		cost_typical: 0.12,
		complete: true,
		enough: true,
	});
	expect(
		starter_outcomes({
			factories: 1,
			finished: starter_outcomes_minimum - 1,
			done: 1,
			cost_typical: 0.2,
			complete: false,
		}),
	).toMatchObject({ succeeded: 0.5, enough: false, complete: false });
});

test('with nothing ended there is no rate or cost', () => {
	expect(
		starter_outcomes({
			factories: 0,
			finished: 0,
			done: 0,
			cost_typical: null,
			complete: true,
		}),
	).toMatchObject({
		succeeded: null,
		cost_typical: null,
		enough: false,
	});
});
