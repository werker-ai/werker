import {
	service_catalog,
	service_for,
} from '#lib/connections/catalog.js';
import type { ConnectionSummary } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ConnectionForm from './connection-form.svelte';

type Submission = {
	element: HTMLFormElement;
	submit: () => Promise<void>;
	result?: { saved: boolean };
};

const mocks = vi.hoisted(() => ({
	submit: vi.fn(),
	clear_key: vi.fn(),
	data: new FormData(),
}));

// Exercise rendered controls and enhancement without making a network request.
// The shared schema and server handler are covered in the Node tests.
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
				set: (value: string) => {
					if (name === '_key') mocks.clear_key(value);
				},
			},
		]),
	);

	const form = {
		fields: { ...fields, issues: () => [] },
		pending: 0,
		validate: async () => {},
		for: () => form,
		preflight: () => form,
		enhance: (
			callback: (submission: Submission) => Promise<void>,
		) => ({
			onsubmit: async (event: SubmitEvent) => {
				event.preventDefault();
				const element = event.currentTarget;

				if (!(element instanceof HTMLFormElement))
					throw new Error('Expected form');

				const submission: Submission = {
					element,
					submit: async () => {
						mocks.data = new FormData(element);
						await mocks.submit();
						submission.result = { saved: true };
					},
				};

				await callback(submission);
			},
		}),
	};

	return { create_connection: form };
});

const connection: ConnectionSummary = {
	id: 'connection',
	adapter: 'github',
	name: 'Source',
	base_url: null,
	config: { repositories: ['owner/repo'] },
	created_at: '2026-11-10T12:00:00Z',
	checked_at: null,
	check_error: null,
	capabilities: [],
};

const catalog = service_catalog(['openai', 'typesafe']);

const entry = (id: string) => {
	const found = catalog.find((item) => item.id === id);

	if (!found) throw new Error(`No catalogue entry ${id}`);

	return found;
};

/** The form for a saved connection, as the connections panel opens it. */
const editing = (saved: ConnectionSummary, onsaved = vi.fn()) =>
	render(ConnectionForm, {
		entry: service_for(saved, catalog),
		connection: saved,
		onsaved,
	});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.data = new FormData();
	mocks.submit.mockResolvedValue(undefined);
});

test('a preset asks only for a name and its credential, and submits its own endpoint', async () => {
	const onsaved = vi.fn();
	await render(ConnectionForm, { entry: entry('slack'), onsaved });
	await expect
		.element(page.getByLabelText('Name', { exact: true }))
		.toHaveValue('Slack');
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByLabelText('Authentication'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('link', { name: 'Where to get one' }))
		.toHaveAttribute('href', 'https://api.slack.com/apps');
	await page.getByLabelText('Bot token').fill('synthetic-token');
	await page
		.getByRole('button', { name: 'Test and connect' })
		.click();
	await vi.waitFor(() => expect(onsaved).toHaveBeenCalledOnce());
	expect(Object.fromEntries(mocks.data)).toMatchObject({
		id: '',
		adapter: 'http',
		name: 'Slack',
		base_url: 'https://slack.com/api',
		auth: 'bearer',
		check_path: '/auth.test',
		_key: 'synthetic-token',
	});
});

test('a preset that needs no credential has no credential field', async () => {
	await render(ConnectionForm, {
		entry: entry('svelte'),
		onsaved: vi.fn(),
	});
	await expect
		.element(page.getByText('This server needs no credential.'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('API key or token'))
		.not.toBeInTheDocument();
	await page
		.getByRole('button', { name: 'Test and connect' })
		.click();
	expect(Object.fromEntries(mocks.data)).toMatchObject({
		adapter: 'mcp',
		base_url: 'https://mcp.svelte.dev/mcp',
		auth: 'none',
	});
});

test('a custom HTTP API asks for its endpoint, test path and authentication', async () => {
	await render(ConnectionForm, {
		entry: entry('http'),
		onsaved: vi.fn(),
	});
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Test path'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Authentication'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('API key or token'))
		.toHaveAttribute('type', 'password');
});

test('editing starts with metadata, repository scope and a blank password', async () => {
	await editing(connection);
	await expect
		.element(page.getByLabelText('Name', { exact: true }))
		.toHaveValue('Source');
	await expect
		.element(page.getByLabelText('GitHub repositories'))
		.toHaveValue('owner/repo');
	await expect
		.element(page.getByLabelText('Test path'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByLabelText('Personal access token'))
		.toHaveAttribute('type', 'password');
	await expect
		.element(page.getByLabelText('Personal access token'))
		.toHaveValue('');
	await expect
		.element(
			page.getByText('Leave blank to keep the saved credential.'),
		)
		.toBeVisible();
});

test('reconnect submits the private credential and clears it after success', async () => {
	const onsaved = vi.fn();
	await editing(connection, onsaved);
	await page
		.getByLabelText('Personal access token')
		.fill('synthetic-replacement');
	await page
		.getByRole('button', { name: 'Test and save changes' })
		.click();
	await vi.waitFor(() => expect(onsaved).toHaveBeenCalledOnce());
	expect(mocks.data.get('_key')).toBe('synthetic-replacement');
	expect(mocks.data.get('id')).toBe('connection');
	expect(mocks.data.get('adapter')).toBe('github');
	expect(mocks.clear_key).toHaveBeenCalledWith('');
	await expect
		.element(page.getByLabelText('Personal access token'))
		.toHaveValue('');
});

test('failed submission keeps editable values and shows safe retry feedback', async () => {
	mocks.submit.mockRejectedValueOnce(
		new Error('Synthetic transport failure'),
	);
	const onsaved = vi.fn();
	await editing(connection, onsaved);
	await page
		.getByLabelText('Name', { exact: true })
		.fill('Updated source');
	await page
		.getByLabelText('Personal access token')
		.fill('synthetic-replacement');
	await page
		.getByRole('button', { name: 'Test and save changes' })
		.click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent(
			'The connection could not be changed. Try again.',
		);
	await expect
		.element(page.getByLabelText('Name', { exact: true }))
		.toHaveValue('Updated source');
	expect(onsaved).not.toHaveBeenCalled();
});

test('MCP header authentication restores endpoint and header metadata, never the key', async () => {
	await editing({
		...connection,
		adapter: 'mcp',
		base_url: 'https://mcp.invalid/tools',
		config: { auth: 'header', header_name: 'X-Api-Key' },
	});
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.toHaveValue('https://mcp.invalid/tools');
	await expect
		.element(page.getByLabelText('Header name'))
		.toHaveValue('X-Api-Key');
	await expect
		.element(page.getByLabelText('API key or token'))
		.toHaveValue('');
});

test('HTTP test paths restore metadata and submit separately from credentials', async () => {
	await editing({
		...connection,
		adapter: 'http',
		base_url: 'https://api.invalid/v1',
		config: { auth: 'bearer', check_path: '/users/@me' },
	});
	await expect
		.element(page.getByLabelText('Test path'))
		.toHaveValue('/users/@me');
	await expect
		.element(
			page.getByText(
				'If you change this URL and leave the credential blank, the saved credential will be sent to the new endpoint.',
			),
		)
		.toBeVisible();
	await page.getByLabelText('Test path').fill('/auth.test');
	await page
		.getByRole('button', { name: 'Test and save changes' })
		.click();
	expect(mocks.data.get('check_path')).toBe('/auth.test');
	expect(mocks.data.get('_key')).toBe('');
});

test('TypeSafe checks disclose usage and URLs are identified as visible metadata', async () => {
	await editing({ ...connection, adapter: 'typesafe', config: {} });
	await expect
		.element(
			page.getByText(
				'Testing TypeSafe makes a small classification request and may incur usage.',
			),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'URLs and test paths are visible connection details. Do not include passwords, tokens or secret webhook URLs. Put credentials in the API key or token field.',
			),
		)
		.toBeVisible();
});

test('unauthenticated HTTP connections have no credential field', async () => {
	await editing({
		...connection,
		adapter: 'http',
		base_url: 'https://api.invalid',
		config: { auth: 'none' },
	});
	await expect
		.element(page.getByLabelText('API key or token'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByLabelText('Header name'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByLabelText('Endpoint URL'))
		.toHaveValue('https://api.invalid');
});
