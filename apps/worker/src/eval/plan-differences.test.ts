import type { PlanReport } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { plan_differences } from './plan-differences.ts';

const plan: PlanReport = {
	schedule: {
		every: 'day',
		hour: 9,
		minute: 0,
		weekday: 1,
		time_zone: 'Europe/London',
		enabled: true,
	},
	needs: [],
	unsupported: [],
};

test('a plan that matches has no differences', () => {
	expect(
		plan_differences({ schedule: { every: 'day', hour: 9 } }, plan),
	).toEqual([]);
});

test('each thing a plan lacks or has too much of is named', () => {
	expect(plan_differences({ schedule: null }, plan)).toEqual([
		'unexpected schedule every day',
	]);
	expect(
		plan_differences(
			{
				schedule: { hour: 8 },
				needs: ['web'],
				unsupported: ['event'],
			},
			plan,
		),
	).toEqual([
		'schedule hour is 9, not 8',
		'need web not listed',
		'unsupported event not listed',
	]);
	expect(
		plan_differences(
			{ schedule: { every: 'day' } },
			{ ...plan, schedule: null },
		),
	).toEqual(['no schedule']);
});
