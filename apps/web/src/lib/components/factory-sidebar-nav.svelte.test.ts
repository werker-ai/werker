import type { Factory } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import FactorySidebarFixture from './factory-sidebar.test-fixture.svelte';

const { query } = vi.hoisted(() => ({
	query:
		vi.fn<
			() => Promise<{ factories: Factory[]; can_create: boolean }>
		>(),
}));

vi.mock('#lib/factories.remote.js', () => ({
	watch_factories: query,
}));

const factories: Factory[] = [
	{
		id: 'research',
		name: 'Research team',
		description: '',
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
		starter: null,
		members: [],
	},
	{
		id: 'research-lab',
		name: 'Research laboratory',
		description: '',
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
		starter: null,
		members: [],
	},
];

beforeEach(async () => {
	query.mockReset();
	query.mockResolvedValue({ factories, can_create: true });
	await page.viewport(1100, 800);
});

test('expands real factories without losing the index link, and supports keyboard collapse', async () => {
	await render(FactorySidebarFixture, { pathname: '/dashboard' });
	await expect
		.element(
			page.getByRole('link', { name: 'Factories', exact: true }),
		)
		.toHaveAttribute('href', '/factories');

	const expand = page.getByRole('button', {
		name: 'Expand factories',
	});

	await expect
		.element(expand)
		.toHaveAttribute('aria-expanded', 'false');
	await expand.click();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toHaveAttribute('href', '/factories/research');
	await expect
		.element(page.getByRole('link', { name: 'Research laboratory' }))
		.toHaveAttribute('href', '/factories/research-lab');
	await userEvent.keyboard('{Enter}');
	await expect
		.element(expand)
		.toHaveAttribute('aria-expanded', 'false');
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.not.toBeInTheDocument();
});

test.each([
	'/factories/research',
	'/factories/research/threads/thread-one',
])(
	'reveals the active factory at %s without marking similarly named routes active',
	async (pathname) => {
		await render(FactorySidebarFixture, { pathname });
		await expect
			.element(
				page.getByRole('button', { name: 'Collapse factories' }),
			)
			.toHaveAttribute('aria-expanded', 'true');
		await expect
			.element(
				page.getByRole('link', {
					name: 'Research team',
					exact: true,
				}),
			)
			.toHaveAttribute('aria-current', 'page');
		await expect
			.element(
				page.getByRole('link', { name: 'Research laboratory' }),
			)
			.not.toHaveAttribute('aria-current');
	},
);

test('reveals a new active factory after navigating from a manually collapsed section', async () => {
	const screen = await render(FactorySidebarFixture, {
		pathname: '/factories/research',
	});

	await page
		.getByRole('button', { name: 'Collapse factories' })
		.click();
	await screen.rerender({
		pathname: '/factories/research-lab/threads/thread-two',
	});
	await expect
		.element(page.getByRole('link', { name: 'Research laboratory' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Research laboratory' }))
		.toHaveAttribute('aria-current', 'page');
});

test('icon collapse keeps the Factories link and restores nested links on expansion', async () => {
	await render(FactorySidebarFixture, {
		pathname: '/factories/research',
	});
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
	await expect
		.element(
			page.getByRole('link', { name: 'Factories', exact: true }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('button', {
				name: 'Collapse factories',
				includeHidden: true,
			}),
		)
		.not.toBeVisible();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toBeVisible();
});

test('mobile sheet shows nested factories and can be dismissed with Escape', async () => {
	await page.viewport(390, 844);
	await render(FactorySidebarFixture, {
		pathname: '/factories/research/threads/thread-one',
	});
	await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
	await expect.element(page.getByRole('dialog')).toBeVisible();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toHaveAttribute('aria-current', 'page');
	await page
		.getByRole('button', { name: 'Collapse factories' })
		.click();
	await expect
		.element(page.getByRole('button', { name: 'Expand factories' }))
		.toBeVisible();
	await expect
		.element(
			page.getByRole('link', {
				name: 'Research team',
				exact: true,
				includeHidden: true,
			}),
		)
		.not.toBeVisible();
	await page
		.getByRole('button', { name: 'Expand factories' })
		.click();
	await userEvent.keyboard('{Escape}');
	await expect
		.element(page.getByRole('dialog'))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toBeVisible();
});

test('shows the empty state and does not query without a tenant', async () => {
	query.mockResolvedValue({ factories: [], can_create: false });
	const screen = await render(FactorySidebarFixture);
	await expect
		.element(page.getByText('No factories yet.'))
		.toBeVisible();
	await screen.unmount();
	query.mockClear();
	await render(FactorySidebarFixture, { enabled: false });
	await expect
		.element(
			page.getByRole('link', { name: 'Factories', exact: true }),
		)
		.toBeVisible();
	expect(query).not.toHaveBeenCalled();
});

test('contains query failures within the nested list', async () => {
	query.mockRejectedValue(new Error('Unavailable'));
	await render(FactorySidebarFixture);
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Factories could not be loaded.');
	await expect
		.element(
			page.getByRole('link', { name: 'Factories', exact: true }),
		)
		.toHaveAttribute('href', '/factories');
});

test('shows a local loading state while the query is pending', async () => {
	const pending = Promise.withResolvers<{
		factories: Factory[];
		can_create: boolean;
	}>();

	query.mockReturnValue(pending.promise);
	await render(FactorySidebarFixture);
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Loading factories…');
	await expect
		.element(
			page.getByRole('link', { name: 'Factories', exact: true }),
		)
		.toBeVisible();
	pending.resolve({ factories, can_create: true });
	await expect
		.element(
			page.getByRole('link', { name: 'Research team', exact: true }),
		)
		.toBeVisible();
});
