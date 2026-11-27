import { member_marks } from '#lib/factory/marks.js';
import type {
	FactoryActiveTurn,
	FactoryStatus,
} from '@werkerai/domain';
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
	await render(StatusStrip, { marks, status });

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
		.element(strip.getByText('1 waiting on you'))
		.toBeVisible();
	await expect.element(strip.getByText('Today $0.42')).toBeVisible();
});

test('before the first status arrives it says it is checking', async () => {
	await render(StatusStrip, { marks, status: undefined });

	await expect
		.element(
			page.getByText('Checking what the team is doing…').first(),
		)
		.toBeVisible();
	await expect
		.element(page.getByText(/waiting on you/))
		.not.toBeInTheDocument();
});
