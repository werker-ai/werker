import { expect, test } from 'vitest';
import {
	intervention_count,
	interventions_per_run,
} from './interventions.ts';

test('interventions are answers, stops and reruns added up', () => {
	expect(
		intervention_count({ answers: 2, stops: 1, reruns: 1 }),
	).toBe(4);
	expect(
		intervention_count({ answers: 0, stops: 0, reruns: 0 }),
	).toBe(0);
});

test('interventions per run has one decimal place, and none without runs', () => {
	expect(interventions_per_run(1, 3)).toBe(0.3);
	expect(interventions_per_run(5, 2)).toBe(2.5);
	expect(interventions_per_run(0, 4)).toBe(0);
	expect(interventions_per_run(0, 0)).toBeNull();
});
