import { expect, test } from 'vitest';
import { intervention_count } from './interventions.ts';

test('interventions are answers, stops and reruns added up', () => {
	expect(
		intervention_count({ answers: 2, stops: 1, reruns: 1 }),
	).toBe(4);
	expect(
		intervention_count({ answers: 0, stops: 0, reruns: 0 }),
	).toBe(0);
});
