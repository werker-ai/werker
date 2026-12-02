import type { RunOverview } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DashboardPage from './+page.svelte';

// What the page gave follow_runs, to report a change with.
type Follow = { changed?: () => void };

const follow = vi.hoisted(() => {
	const holder: Follow = {};

	return holder;
});

const mocks = vi.hoisted(() => ({
	get_run_overview: vi.fn(),
	refresh: vi.fn(),
	rerun_run: vi.fn(),
	goto: vi.fn(),
	toast_error: vi.fn(),
	page: {
		data: {
			run_permissions: { run_agent: true, run_workflow: true },
		},
	},
}));

vi.mock('#lib/remote/runs.remote.js', () => ({
	get_run_overview: mocks.get_run_overview,
	rerun_run: mocks.rerun_run,
}));

vi.mock('$app/state', () => ({ page: mocks.page }));

vi.mock('#lib/run/workspace-activity.js', async () => {
	const { readable } = await import('svelte/store');

	return { workspace_activity: readable({ connected: true }) };
});

vi.mock('#lib/run/follow-runs.js', () => ({
	follow_runs: (changed: () => void) => {
		follow.changed = changed;

		return () => (follow.changed = undefined);
	},
}));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));

vi.mock('svelte-sonner', () => ({
	toast: { error: mocks.toast_error },
}));

const days: RunOverview['days'] = Array.from(
	{ length: 14 },
	(_, index) => ({
		date: `2026-11-${String(index + 11).padStart(2, '0')}`,
		done: index % 3,
		failed: index === 13 ? 2 : 0,
		stopped: 0,
		waiting: 0,
		active: index === 13 ? 1 : 0,
	}),
);

const overview: RunOverview = {
	days,
	week: { runs: 12, done: 6, failed: 2, median_seconds: 125 },
	saved: [
		{
			kind: 'workflow',
			id: 'workflow-1',
			name: 'Weekly report',
			run_count: 4,
			last_run_id: 'run-9',
			last_run_status: 'done',
			last_run_at: '2026-11-24 09:30:00+00',
		},
		{
			kind: 'agent',
			id: 'agent-1',
			name: 'Analyst',
			run_count: 1,
			last_run_id: 'run-3',
			last_run_status: 'failed',
			last_run_at: '2026-11-23 16:05:00+00',
		},
		{
			kind: 'agent',
			id: 'agent-2',
			name: 'Reviewer',
			run_count: 0,
			last_run_id: null,
			last_run_status: null,
			last_run_at: null,
		},
	],
};

const nothing: RunOverview = {
	days: days.map((day) => ({
		...day,
		done: 0,
		failed: 0,
		active: 0,
	})),
	week: { runs: 0, done: 0, failed: 0, median_seconds: null },
	saved: [],
};

/** A run being started, until the test says which run it became. */
type Starting = { finish?: (run_id: string) => void };

/** The workspace's runs changing, as the page's feed reports it. */
type Feed = { change: () => void };

/** The workspace's runs changing after the page has its first list. */
function set_feed(): Feed {
	return { change: () => follow.changed?.() };
}

const show = (data: RunOverview) =>
	mocks.get_run_overview.mockImplementation(() =>
		Object.assign(Promise.resolve(data), { refresh: mocks.refresh }),
	);

const tile = (label: string) =>
	page.getByText(label, { exact: true }).element().parentElement;

const saved_item = (name: string) =>
	page.getByRole('listitem').filter({ hasText: name });

beforeEach(() => {
	vi.resetAllMocks();
	localStorage.clear();
	mocks.page.data.run_permissions.run_agent = true;
	mocks.page.data.run_permissions.run_workflow = true;
	show(overview);
	set_feed();
});

test('the tiles show the last 7 days, read for the viewer’s time zone', async () => {
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await expect
		.element(page.getByText('Runs, last 7 days', { exact: true }))
		.toBeVisible();
	expect(tile('Runs, last 7 days')).toHaveTextContent(
		'Runs, last 7 days 12',
	);
	expect(tile('Success rate')).toHaveTextContent(
		'Success rate 75% 6 of 8 finished runs',
	);
	expect(tile('Median duration')).toHaveTextContent(
		'Median duration 2m 05s Of runs that finished',
	);
	expect(tile('Failed, last 7 days')).toHaveTextContent(
		'Failed, last 7 days 2',
	);
	expect(mocks.get_run_overview).toHaveBeenCalledWith(
		Intl.DateTimeFormat().resolvedOptions().timeZone,
	);
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Live');
});

test('a workspace with no runs is pointed at New instead of empty numbers', async () => {
	show(nothing);
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await expect
		.element(page.getByText('No runs yet. Start one from New.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Describe the work.' }))
		.toHaveAttribute('href', '/new');
	await expect
		.element(page.getByText('Runs, last 7 days'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Workflows and agents'))
		.not.toBeInTheDocument();
});

test('each saved item links to its page and shows its last run, or that it has none', async () => {
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await expect
		.element(page.getByRole('link', { name: 'Weekly report' }))
		.toHaveAttribute('href', '/workflows/workflow-1');
	await expect
		.element(page.getByRole('link', { name: 'Analyst' }))
		.toHaveAttribute('href', '/agents/agent-1');
	await expect
		.element(
			saved_item('Weekly report').getByText('4 runs', {
				exact: true,
			}),
		)
		.toBeVisible();
	await expect
		.element(
			saved_item('Analyst').getByText('1 run', { exact: true }),
		)
		.toBeVisible();
	await expect
		.element(
			saved_item('Weekly report').getByText(
				new Date('2026-11-24T09:30:00Z').toLocaleString(undefined, {
					dateStyle: 'medium',
					timeStyle: 'short',
				}),
			),
		)
		.toBeVisible();
	await expect
		.element(saved_item('Reviewer').getByText('Not run yet'))
		.toBeVisible();
	await expect
		.element(saved_item('Reviewer').getByRole('button'))
		.not.toBeInTheDocument();
});

test('Run again starts the item’s last run again and opens the new run', async () => {
	const started: Starting = {};

	mocks.rerun_run.mockReturnValue(
		new Promise<string>((resolve) => {
			started.finish = resolve;
		}),
	);
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await saved_item('Analyst')
		.getByRole('button', { name: 'Run again' })
		.click();

	// Its button says so, and the others wait.
	await expect
		.element(
			saved_item('Analyst').getByRole('button', {
				name: 'Starting…',
			}),
		)
		.toBeDisabled();
	await expect
		.element(
			saved_item('Weekly report').getByRole('button', {
				name: 'Run again',
			}),
		)
		.toBeDisabled();
	expect(mocks.rerun_run).toHaveBeenCalledExactlyOnceWith('run-3');

	started.finish?.('run-10');

	await vi.waitFor(() =>
		expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
			'/runs/run-10',
		),
	);
	await expect
		.element(
			saved_item('Analyst').getByRole('button', {
				name: 'Run again',
			}),
		)
		.toBeEnabled();
});

test('a run that cannot start again says why and the buttons come back', async () => {
	mocks.rerun_run.mockRejectedValue(new Error('No model allowed'));
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await saved_item('Weekly report')
		.getByRole('button', { name: 'Run again' })
		.click();

	await vi.waitFor(() =>
		expect(mocks.toast_error).toHaveBeenCalledExactlyOnceWith(
			'No model allowed',
		),
	);
	expect(mocks.goto).not.toHaveBeenCalled();
	await expect
		.element(
			saved_item('Weekly report').getByRole('button', {
				name: 'Run again',
			}),
		)
		.toBeEnabled();
});

test('Run again is offered only for what the member may run', async () => {
	mocks.page.data.run_permissions.run_agent = false;
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	await expect
		.element(
			saved_item('Weekly report').getByRole('button', {
				name: 'Run again',
			}),
		)
		.toBeVisible();
	await expect
		.element(saved_item('Analyst').getByRole('button'))
		.not.toBeInTheDocument();
});

test('the numbers are read again when the workspace’s runs change, not for the list as it is', async () => {
	const feed = set_feed();

	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(page.getByText('Runs, last 7 days', { exact: true }))
		.toBeVisible();
	expect(mocks.refresh).not.toHaveBeenCalled();

	feed.change();
	await vi.waitFor(() =>
		expect(mocks.refresh).toHaveBeenCalledOnce(),
	);

	feed.change();
	await vi.waitFor(() =>
		expect(mocks.refresh).toHaveBeenCalledTimes(2),
	);
});

test('the chart is drawn as an area or as bars, and the choice is kept in this browser', async () => {
	await render(DashboardPage, {}, { wrapper: Tooltip.Provider });

	const area = page.getByRole('radio', { name: 'Area chart' });
	const bars = page.getByRole('radio', { name: 'Bar chart' });

	await expect.element(area).toBeChecked();
	await bars.hover();
	await expect
		.element(page.getByRole('tooltip'))
		.toHaveTextContent('Bar chart');

	await bars.click();

	await expect.element(bars).toBeChecked();
	expect(localStorage.getItem('werker:dashboard-chart')).toBe('bars');
});
