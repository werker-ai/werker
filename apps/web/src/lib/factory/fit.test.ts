import type {
	StarterChange,
	StarterChangeState,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import { team_fitting } from './fit.ts';

const change = (
	status: StarterChange['status'],
	auto_apply: boolean,
): StarterChangeState => ({
	change: {
		id: 'change',
		target: { kind: 'factory', id: 'factory' },
		auto_apply,
		run_id: 'run',
		request: 'Fit this team to the brief.',
		status,
		proposal: null,
		changes: [],
		stale: false,
		error: null,
		requested_by: null,
		created_at: '2026-11-28T00:00:00Z',
	},
	events: [],
});

test('only creation’s fit, while it works, holds messages back', () => {
	expect(team_fitting(change('working', true))).toBe(true);
	expect(team_fitting(change('applied', true))).toBe(false);
	expect(team_fitting(change('failed', true))).toBe(false);
	expect(team_fitting(change('working', false))).toBe(false);
	expect(team_fitting({ change: null, events: [] })).toBe(false);
	expect(team_fitting(undefined)).toBe(false);
});
