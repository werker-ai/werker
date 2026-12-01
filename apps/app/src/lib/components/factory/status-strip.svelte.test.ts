import { member_marks } from '#lib/factory/marks.js';
import type {
	FactoryActiveTurn,
	FactoryStatus,
} from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import StatusStrip from './status-strip.svelte';

const marks = member_marks([
	{ agent_id: 'lead', name: 'Team Lead' },
	{ agent_id: 'dev', name: 'SvelteKit Developer' },
	{ agent_id: 'qa', name: 'Quality Reviewer' },
	{ agent_id: 'ux', name: 'UX Designer' },
]);

const turn = (
	agent_id: string,
	status: FactoryActiveTurn['status'],
	extra: Partial<FactoryActiveTurn> = {},
): FactoryActiveTurn => ({
	run_id: `run-${agent_id}`,
	agent_id,
	thread_id: 'room',
	subject: 'Build the first version',
	status,
	listening: false,
	queued_at: new Date().toISOString(),
	started_at: new Date(Date.now() - 125_000).toISOString(),
	needs: status === 'needs_input' ? 'Where should builds go?' : null,
	resumes: 0,
	answering: {
		author_agent_id: 'lead',
		excerpt: 'Build the task list',
	},
	...extra,
});

const status: FactoryStatus = {
	turns: [turn('dev', 'running'), turn('qa', 'needs_input')],
	asks: [
		{ agent_id: 'lead', thread_id: 'room', waiting_on: ['dev'] },
	],
	rooms: [],
	cost: 0.4213,
	cost_complete: true,
	project: null,
};

test('each member shows its colour, its state and what it is doing', async () => {
	await render(
		StatusStrip,
		{ marks, status },
		{ wrapper: Tooltip.Provider },
	);

	const strip = page.getByRole('region', { name: 'Team now' });

	await expect
		.element(strip.getByText('Waiting for SD'))
		.toBeVisible();
	await expect
		.element(
			strip.getByText(/Working 2m 0\ds · TL: Build the task list/),
		)
		.toBeVisible();
	await expect
		.element(strip.getByText('Waiting for your answer'))
		.toBeVisible();
	await expect.element(strip.getByText('Idle')).toBeVisible();
	await expect
		.element(strip.getByText('1 waiting for you'))
		.toBeVisible();
	await expect.element(strip.getByText('Today $0.42')).toBeVisible();
});

test('before the first status arrives it says it is checking', async () => {
	await render(
		StatusStrip,
		{ marks, status: undefined },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(
			page.getByText('Checking what the team is doing…').first(),
		)
		.toBeVisible();
	await expect
		.element(page.getByText(/waiting for you/))
		.not.toBeInTheDocument();
});

const shape = {
	teams: [
		{ id: 'fe', name: 'Frontend' },
		{ id: 'be', name: 'Backend' },
	],
	members: [
		{
			agent_id: 'head',
			name: 'Factory Lead',
			role: 'lead' as const,
			team_id: null,
		},
		{
			agent_id: 'fl',
			name: 'Frontend Lead',
			role: 'team_lead' as const,
			team_id: 'fe',
		},
		{
			agent_id: 'sd',
			name: 'Storefront Developer',
			role: 'member' as const,
			team_id: 'fe',
		},
		{
			agent_id: 'bl',
			name: 'Backend Lead',
			role: 'team_lead' as const,
			team_id: 'be',
		},
		{
			agent_id: 'oa',
			name: 'Orders API Developer',
			role: 'member' as const,
			team_id: 'be',
		},
	],
};

const team_marks = member_marks(shape.members, shape.teams);

test('with teams the strip has the factory row, one row per team and the totals', async () => {
	await render(
		StatusStrip,
		{
			marks: team_marks,
			shape,
			status: {
				...status,
				turns: [turn('sd', 'running'), turn('bl', 'needs_input')],
				asks: [],
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	const strip = page.getByRole('region', { name: 'Team now' });
	const rows = strip.getByTestId('strip-row');

	const row = (index: number, text: string) =>
		expect
			.element(
				rows.nth(index).getByText(text, { exact: true }).first(),
			)
			.toBeVisible();

	await row(0, 'Factory');
	await row(0, 'Factory Lead');
	await row(1, 'Frontend');
	await row(1, 'Frontend Lead');
	await row(1, 'SD');
	await expect
		.element(rows.nth(1).getByText(/^Working 2m/))
		.toBeVisible();
	await row(2, 'Backend');
	await row(2, 'BL');
	await row(2, 'Waiting for your answer');
	expect(rows.elements()).toHaveLength(3);
	await expect.element(strip.getByText('1 working')).toBeVisible();
	await expect
		.element(strip.getByText('1 waiting for you'))
		.toBeVisible();
	await expect.element(strip.getByText('Today $0.42')).toBeVisible();
});

test('with one team the strip stays one cell per member', async () => {
	await render(
		StatusStrip,
		{
			marks,
			status,
			shape: {
				teams: [{ id: 'team', name: 'Team' }],
				members: [],
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByTestId('strip-row'))
		.not.toBeInTheDocument();
	await expect.element(page.getByText('UX Designer')).toBeVisible();
});
