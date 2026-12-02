import {
	delete_connection,
	get_connection_adapters,
	test_connection,
} from '#lib/remote/connections.remote.js';
import type { ConnectionSummary } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import ConnectionsPanel from './connections-panel.svelte';

// The connect dialog renders the real form, so the remote form needs
// enough of its shape to draw fields. Submitting is covered by the
// form's own tests.
vi.mock('#lib/remote/connections.remote.js', () => {
	const fields = Object.fromEntries(
		[
			'id',
			'adapter',
			'name',
			'base_url',
			'check_path',
			'_key',
			'auth',
			'header_name',
			'service',
			'repositories',
		].map((name) => [
			name,
			{
				as: (type: string, value = '') => ({ type, name, value }),
				value: () => undefined,
				issues: () => [],
				set: () => {},
			},
		]),
	);

	const form = {
		fields: { ...fields, issues: () => [] },
		pending: 0,
		validate: async () => {},
		for: () => form,
		preflight: () => form,
		enhance: () => ({}),
	};

	return {
		get_connection_adapters: vi.fn(),
		test_connection: vi.fn(),
		delete_connection: vi.fn(),
		create_connection: form,
	};
});

const connection: ConnectionSummary = {
	id: 'connection',
	adapter: 'github',
	name: 'Source repositories',
	base_url: null,
	config: { repositories: ['owner/repo'] },
	created_at: '2026-11-10T12:00:00Z',
	checked_at: '2026-11-10T12:00:00Z',
	check_error: null,
	capabilities: ['github@1'],
};

const slack: ConnectionSummary = {
	...connection,
	id: 'slack',
	adapter: 'http',
	name: 'Team chat',
	base_url: 'https://slack.com/api',
	config: { auth: 'bearer', check_path: '/auth.test' },
	capabilities: [],
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(get_connection_adapters).mockResolvedValue({
		adapters: ['openai'],
		can_create: true,
		can_update: true,
		can_delete: true,
	});
	vi.mocked(test_connection).mockResolvedValue({
		ok: true,
		message: 'GitHub is reachable.',
		details: ['Repository access verified.'],
	});
	vi.mocked(delete_connection).mockResolvedValue(undefined);
});

test('shows persisted connection status and a safe failed test with retry available', async () => {
	vi.mocked(test_connection).mockResolvedValueOnce({
		ok: false,
		message: 'Credentials were rejected.',
	});
	await render(
		ConnectionsPanel,
		{ connections: [connection] },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Connected', { exact: true }).first())
		.toBeVisible();
	await expect
		.element(page.getByText(/GitHub · 1 repository/))
		.toBeVisible();
	await page
		.getByRole('button', { name: 'Test connection', exact: true })
		.click();
	await expect
		.element(page.getByRole('status', { name: 'Test connection' }))
		.toHaveTextContent('Credentials were rejected.');
	expect(test_connection).toHaveBeenCalledWith('connection');
	await page
		.getByRole('button', { name: 'Test connection', exact: true })
		.click();
	await expect
		.element(page.getByRole('status', { name: 'Test connection' }))
		.toHaveTextContent('GitHub is reachable.');
	await expect
		.element(page.getByText('Repository access verified.'))
		.toBeVisible();
});

test('requires confirmation before disconnecting and shows active-run failures', async () => {
	vi.mocked(delete_connection).mockRejectedValueOnce({
		body: { message: 'This connection is used by an active run.' },
	});
	await render(
		ConnectionsPanel,
		{
			connections: [{ ...connection, adapter: 'openai' }],
		},
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'More actions' }).click();
	await page
		.getByRole('menuitem', { name: 'Disconnect', exact: true })
		.click();
	await expect.element(page.getByRole('alertdialog')).toBeVisible();
	expect(delete_connection).not.toHaveBeenCalled();
	await page
		.getByRole('button', { name: 'Disconnect', exact: true })
		.click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('This connection is used by an active run.');
	expect(delete_connection).toHaveBeenCalledWith('connection');
});

test('read-only viewers see metadata and status without Add connection or management actions', async () => {
	vi.mocked(get_connection_adapters).mockResolvedValue({
		adapters: ['openai'],
		can_create: false,
		can_update: false,
		can_delete: false,
	});
	await render(
		ConnectionsPanel,
		{
			connections: [{ ...connection, checked_at: null }],
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Not tested', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Add connection' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Test connection' }))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'More actions' }).click();
	await expect
		.element(
			page.getByRole('menuitem', { name: 'Copy connection ID' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('menuitem', { name: 'Edit / reconnect' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('menuitem', { name: 'Disconnect' }))
		.not.toBeInTheDocument();
});

test('a saved check failure offers reconnecting, which opens that service with its saved name', async () => {
	await render(
		ConnectionsPanel,
		{
			connections: [
				{ ...slack, check_error: 'Credentials were rejected.' },
			],
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Needs attention', { exact: true }))
		.toBeVisible();
	await expect
		.element(
			page.getByText('Credentials were rejected.', { exact: true }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Reconnect' }).click();
	await expect
		.element(page.getByRole('dialog', { name: 'Manage Slack' }))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Name', { exact: true }))
		.toHaveValue('Team chat');
	await expect
		.element(page.getByLabelText('Bot token'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.not.toBeInTheDocument();
});

test('Add connection opens a searchable picker that connects a service through its own dialog', async () => {
	await render(
		ConnectionsPanel,
		{ connections: [] },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText(/Nothing connected yet/))
		.toBeVisible();
	await expect
		.element(page.getByRole('option', { name: /Linear/ }))
		.not.toBeInTheDocument();
	await page
		.getByRole('button', { name: 'Add connection' })
		.first()
		.click();
	await page.getByPlaceholder('Search services…').fill('linear');
	await expect
		.element(page.getByRole('option', { name: /Discord/ }))
		.not.toBeInTheDocument();
	await page.getByRole('option', { name: /Linear/ }).click();
	await expect
		.element(page.getByRole('dialog', { name: 'Connect Linear' }))
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'Agents can discover and call this server’s tools.',
			),
		)
		.toBeVisible();
	await expect.element(page.getByLabelText('API key')).toBeVisible();
});

test('the picker marks a service that is already connected', async () => {
	await render(
		ConnectionsPanel,
		{ connections: [slack] },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Add connection' }).click();
	await expect
		.element(page.getByRole('option', { name: /Slack.*Connected/ }))
		.toBeVisible();
	await expect
		.element(page.getByRole('option', { name: /Discord/ }))
		.toBeVisible();
	await expect
		.element(page.getByRole('option', { name: /Discord.*Connected/ }))
		.not.toBeInTheDocument();
});

test('search, category and status narrow the connections', async () => {
	await render(
		ConnectionsPanel,
		{
			connections: [
				connection,
				{ ...slack, check_error: 'Credentials were rejected.' },
			],
		},
		{ wrapper: Tooltip.Provider },
	);

	const search = page.getByRole('searchbox', {
		name: 'Search connections',
	});

	await search.fill('slack');
	await expect
		.element(page.getByText('Team chat', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('Source repositories', { exact: true }))
		.not.toBeInTheDocument();
	await search.fill('no such service');
	await expect
		.element(page.getByText('No connections match.'))
		.toBeVisible();
	await page
		.getByRole('button', { name: 'Clear search and filters' })
		.click();
	await page.getByRole('button', { name: 'Category' }).click();
	await page.getByRole('menuitemcheckbox', { name: /Code/ }).click();
	await expect
		.element(page.getByText('Source repositories', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('Team chat', { exact: true }))
		.not.toBeInTheDocument();
	await userEvent.keyboard('{Escape}');
	await page.getByRole('button', { name: /Category/ }).click();
	await page.getByRole('menuitem', { name: 'Show all' }).click();
	await page.getByRole('button', { name: 'Status' }).click();
	await page
		.getByRole('menuitemcheckbox', { name: /Needs attention/ })
		.click();
	await expect
		.element(page.getByText('Team chat', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('Source repositories', { exact: true }))
		.not.toBeInTheDocument();
});
