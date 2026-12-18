import {
	get_instance,
	save_instance,
	save_sandbox_key,
} from '#lib/remote/admin.remote.js';
import type { InstanceSettingsView } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import SandboxSettings from './settings.svelte';

vi.mock('#lib/remote/admin.remote.js', () => ({
	get_instance: vi.fn(),
	save_instance: vi.fn(),
	save_sandbox_key: vi.fn(),
}));

const docker_host: InstanceSettingsView = {
	worker_concurrency: 2,
	default_workspace_run_limit: null,
	sandbox_adapter: 'docker-gvisor',
	sandbox_host: 'ssh://deploy@sandbox-host',
	sandbox_image: 'node:22-alpine',
	sandbox_memory_mb: 1024,
	sandbox_cpus: 1,
	sandbox_pids_limit: 1024,
	sandbox_max_running: null,
	sandbox_stop_waiting: true,
	sandbox_network: 'none',
	sandbox_allowed_hosts: [],
	attachment_count: 5,
	attachment_file_mb: 10,
	sandbox_key_set: false,
	host_check: {
		host: 'ssh://deploy@sandbox-host',
		cpus: 4,
		memory_mb: 8192,
		checked_at: new Date().toISOString(),
		error: null,
	},
};

const docker_cloud: InstanceSettingsView = {
	...docker_host,
	sandbox_adapter: 'docker-cloud',
	sandbox_host: 'https://connect.docker.com/sandboxes',
	sandbox_cpus: 1,
	sandbox_memory_mb: 2048,
	sandbox_pids_limit: null,
	host_check: {
		host: 'https://connect.docker.com/sandboxes',
		cpus: null,
		memory_mb: null,
		checked_at: new Date().toISOString(),
		error: null,
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(save_instance).mockResolvedValue(undefined);
	vi.mocked(save_sandbox_key).mockResolvedValue(undefined);
});

test('a Docker host shows its size, and picking Docker cloud saves its address and smallest size before any key', async () => {
	vi.mocked(get_instance).mockResolvedValue(docker_cloud);
	await render(SandboxSettings, { settings: docker_host });

	await expect.element(page.getByText('Connected')).toBeVisible();
	await expect
		.element(page.getByText('4 CPUs · 8.0 GB memory'))
		.toBeVisible();

	await page
		.getByRole('radio', { name: /Docker Cloud Sandboxes/ })
		.click();

	// The key belongs to the saved provider: none can be added yet.
	await expect
		.element(page.getByText(/Save the change of provider/))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Personal access token'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Micro · 1 CPU · 2 GB'))
		.toBeVisible();

	await page
		.getByRole('button', { name: 'Save', exact: true })
		.click();

	expect(save_instance).toHaveBeenCalledWith(
		expect.objectContaining({
			sandbox_adapter: 'docker-cloud',
			sandbox_host: 'https://connect.docker.com/sandboxes',
			sandbox_cpus: 1,
			sandbox_memory_mb: 2048,
			// Hosted sandboxes start with the provider's open network.
			sandbox_network: 'open',
		}),
	);
});

test('Docker cloud saves the Docker ID and token as one key', async () => {
	await render(SandboxSettings, { settings: docker_cloud });

	const save = page.getByRole('button', { name: 'Save key' });

	await page
		.getByLabelText('Personal access token')
		.fill('dckr_pat_1');
	// The token alone is not a key: Docker needs the ID too.
	await expect.element(save).toBeDisabled();
	await page.getByLabelText('Docker ID').fill('someone');
	await save.click();

	expect(save_sandbox_key).toHaveBeenCalledWith('someone:dckr_pat_1');
});

test('allowed sites on Docker cloud ask for the sites', async () => {
	await render(SandboxSettings, { settings: docker_cloud });

	await page
		.getByRole('radio', { name: 'Only the allowed sites' })
		.click();

	await expect
		.element(page.getByLabelText('Allowed sites'))
		.toBeVisible();
});

test('a failed check shows what the worker reported', async () => {
	await render(SandboxSettings, {
		settings: {
			...docker_cloud,
			host_check: {
				...docker_cloud.host_check,
				error: 'Docker refused the Docker ID and access token.',
			},
		},
	});

	await expect
		.element(page.getByText('Check failed').first())
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'Docker refused the Docker ID and access token.',
			),
		)
		.toBeVisible();
});

test('a failed check is not shown for a provider picked but not saved', async () => {
	await render(SandboxSettings, {
		settings: {
			...docker_host,
			host_check: {
				...docker_host.host_check,
				error: 'spawn docker ENOENT',
			},
		},
	});

	await expect
		.element(page.getByText('spawn docker ENOENT'))
		.toBeVisible();

	await page
		.getByRole('radio', { name: /Docker Cloud Sandboxes/ })
		.click();

	await expect
		.element(page.getByText('spawn docker ENOENT'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Check failed'))
		.not.toBeInTheDocument();
});

test('an open network is offered for a hosted provider and not for a Docker host', async () => {
	const hosted = await render(SandboxSettings, {
		settings: docker_cloud,
	});

	await expect
		.element(page.getByRole('radio', { name: 'Open', exact: true }))
		.toBeVisible();
	await hosted.unmount();

	await render(SandboxSettings, { settings: docker_host });
	await expect
		.element(page.getByRole('radio', { name: 'No network' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('radio', { name: 'Open', exact: true }))
		.not.toBeInTheDocument();
});

test('E2B saves the API key separately from the worker template mapping', async () => {
	const settings: InstanceSettingsView = {
		...docker_host,
		sandbox_adapter: 'e2b',
		sandbox_host: 'https://api.e2b.app',
		host_check: {
			...docker_cloud.host_check,
			host: 'https://api.e2b.app',
		},
	};

	vi.mocked(get_instance).mockResolvedValue(settings);
	await render(SandboxSettings, { settings });
	await page.getByLabelText('E2B API key').fill('fixture-key');
	await page.getByRole('button', { name: 'Save key' }).click();
	expect(save_sandbox_key).toHaveBeenCalledWith('fixture-key');
});
