import type { PlanReport } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { plan_text } from './generate-phase.ts';

const need = { hosts: [], connection: null, service: null };

test('a plan that asked for nothing has no text', () => {
	expect(
		plan_text({ schedule: null, needs: [], unsupported: [] }),
	).toBe('');
});

test('a plan lists its schedule, needs, what is not ready and what is not supported', () => {
	const plan: PlanReport = {
		schedule: {
			every: 'day',
			minute: 0,
			hour: 9,
			weekday: 1,
			time_zone: 'UTC',
			enabled: false,
		},
		needs: [
			{ ...need, ability: 'web', ready: false, missing: 'network' },
			{ ...need, ability: 'shell', ready: true },
		],
		unsupported: [{ part: 'delivery', what: 'email me' }],
	};

	expect(plan_text(plan)).toBe(
		'schedule: every day (off until its needs are ready); needs: web, shell; not ready: web (network); not supported: delivery',
	);
});

test('a schedule whose needs are ready is on', () => {
	expect(
		plan_text({
			schedule: {
				every: 'hour',
				minute: 0,
				hour: 9,
				weekday: 1,
				time_zone: 'UTC',
				enabled: true,
			},
			needs: [],
			unsupported: [],
		}),
	).toBe('schedule: every hour (on)');
});
