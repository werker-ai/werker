import type { InstanceSettingsView } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	checked_current,
	draft_changed,
	draft_from_saved,
	draft_size,
	host_status,
	key_to_save,
	save_payload,
	switch_adapter,
	with_size,
} from './draft.ts';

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
	sandbox_network: 'gateway',
	sandbox_allowed_hosts: ['example.com', 'registry.npmjs.org'],
	attachment_count: 5,
	attachment_file_mb: 10,
	sandbox_key_set: false,
	host_check: {
		host: 'ssh://deploy@sandbox-host',
		cpus: 4,
		memory_mb: 8192,
		checked_at: '2026-11-10T12:00:00Z',
		error: null,
	},
};

const docker_cloud: InstanceSettingsView = {
	...docker_host,
	sandbox_adapter: 'docker-cloud',
	sandbox_host: 'https://connect.docker.com/sandboxes',
	sandbox_memory_mb: 4096,
	sandbox_cpus: 2,
	sandbox_network: 'open',
};

test('the draft holds a missing host as empty text and the allowed sites one per line', () => {
	const draft = draft_from_saved({
		...docker_host,
		sandbox_host: null,
	});

	expect(draft.sandbox_host).toBe('');
	expect(draft.sandbox_allowed_hosts).toBe(
		'example.com\nregistry.npmjs.org',
	);
	expect(draft).not.toHaveProperty('host_check');
	expect(draft).not.toHaveProperty('sandbox_key_set');
});

test('an unedited draft saves the settings it came from, without the default image', () => {
	// The default image is changed on the Images card, not saved here.
	const {
		host_check: _check,
		sandbox_key_set: _key_set,
		sandbox_image: _image,
		...saved
	} = docker_host;

	expect(save_payload(draft_from_saved(docker_host))).toEqual(saved);
});

test('saving trims the host, turns an empty one and emptied numbers into null, and defaults runs per worker to 1', () => {
	const draft = {
		...draft_from_saved(docker_host),
		sandbox_host: '   ',
		sandbox_cpus: null,
		sandbox_memory_mb: null,
		worker_concurrency: null,
		sandbox_allowed_hosts: 'a.example\n\nb.example',
	};

	expect(save_payload(draft)).toMatchObject({
		sandbox_host: null,
		sandbox_cpus: null,
		sandbox_memory_mb: null,
		worker_concurrency: 1,
		// Blank lines are sent as typed.
		sandbox_allowed_hosts: ['a.example', '', 'b.example'],
	});
	expect(
		save_payload({ ...draft, sandbox_host: ' ssh://box ' })
			.sandbox_host,
	).toBe('ssh://box');
});

test('a draft is changed only when a field differs from the saved settings', () => {
	const draft = draft_from_saved(docker_host);

	expect(draft_changed(draft, docker_host)).toBe(false);
	expect(
		draft_changed({ ...draft, sandbox_cpus: 2 }, docker_host),
	).toBe(true);
	// The default image is changed on the Images card, saved at once:
	// it is not part of the draft, so saving the draft never undoes it.
	expect(
		draft_changed(draft, {
			...docker_host,
			sandbox_image: 'node:24',
		}),
	).toBe(false);
	expect(save_payload(draft)).not.toHaveProperty('sandbox_image');
});

test('picking a hosted provider fills in its address, opens the network and takes the Docker size that fits', () => {
	const next = switch_adapter(
		draft_from_saved(docker_host),
		docker_host,
		'docker-cloud',
	);

	expect(next).toMatchObject({
		sandbox_adapter: 'docker-cloud',
		sandbox_host: 'https://connect.docker.com/sandboxes',
		sandbox_network: 'open',
		sandbox_cpus: 1,
		sandbox_memory_mb: 2048,
	});

	const daytona = switch_adapter(
		draft_from_saved(docker_host),
		docker_host,
		'daytona',
	);

	// Daytona takes any limits, so they stay as they were.
	expect(daytona).toMatchObject({
		sandbox_host: 'https://app.daytona.io/api',
		sandbox_network: 'open',
		sandbox_cpus: 1,
		sandbox_memory_mb: 1024,
	});
});

test('picking a Docker host from a hosted provider empties the host and closes an open network', () => {
	const next = switch_adapter(
		draft_from_saved(docker_cloud),
		docker_cloud,
		'docker-gvisor',
	);

	expect(next).toMatchObject({
		sandbox_adapter: 'docker-gvisor',
		sandbox_host: '',
		sandbox_network: 'none',
		sandbox_cpus: 2,
		sandbox_memory_mb: 4096,
	});

	const gateway = switch_adapter(
		{ ...draft_from_saved(docker_cloud), sandbox_network: 'gateway' },
		docker_cloud,
		'docker-gvisor',
	);

	expect(gateway?.sandbox_network).toBe('gateway');
});

test('going back to the saved provider brings back its saved address and network', () => {
	const away = switch_adapter(
		draft_from_saved(docker_host),
		docker_host,
		'daytona',
	);

	expect(away).not.toBeNull();

	const back = switch_adapter(
		away ?? draft_from_saved(docker_host),
		docker_host,
		'docker-gvisor',
	);

	expect(back).toMatchObject({
		sandbox_host: 'ssh://deploy@sandbox-host',
		sandbox_network: 'gateway',
	});
});

test('picking the same provider, or something that is not one, changes nothing', () => {
	const draft = draft_from_saved(docker_host);

	expect(
		switch_adapter(draft, docker_host, 'docker-gvisor'),
	).toBeNull();
	expect(switch_adapter(draft, docker_host, '')).toBeNull();
	expect(switch_adapter(draft, docker_host, 'podman')).toBeNull();
});

test('a Docker size sets both limits, and an unknown size sets neither', () => {
	const draft = draft_from_saved(docker_host);

	expect(draft_size(draft).name).toBe('Micro');
	expect(with_size(draft, 'Medium')).toMatchObject({
		sandbox_cpus: 4,
		sandbox_memory_mb: 8192,
	});
	expect(draft_size(with_size(draft, 'Medium')).name).toBe('Medium');
	expect(with_size(draft, 'Huge')).toBe(draft);
});

test('one key is saved for Daytona, and the Docker ID with the token for Docker cloud', () => {
	expect(key_to_save('daytona', ' dtn_1 ', '')).toBe('dtn_1');
	expect(key_to_save('daytona', '  ', '')).toBeNull();
	expect(key_to_save('docker-cloud', 'dckr_pat_1', ' someone ')).toBe(
		'someone:dckr_pat_1',
	);
	// The token alone is not a key, and an ID cannot hold the separator.
	expect(key_to_save('docker-cloud', 'dckr_pat_1', '')).toBeNull();
	expect(key_to_save('docker-cloud', 'dckr_pat_1', 'a:b')).toBeNull();
	expect(key_to_save('docker-cloud', '', 'someone')).toBeNull();
});

test('the status is off without a host, checking until that host is checked, then ok or failed', () => {
	expect(host_status({ ...docker_host, sandbox_host: null })).toBe(
		'off',
	);
	expect(
		host_status({ ...docker_host, sandbox_host: 'ssh://other@box' }),
	).toBe('checking');
	expect(
		checked_current({
			...docker_host,
			sandbox_host: 'ssh://other@box',
		}),
	).toBe(false);
	expect(host_status(docker_host)).toBe('ok');
	expect(checked_current(docker_host)).toBe(true);
	expect(
		host_status({
			...docker_host,
			host_check: { ...docker_host.host_check, error: 'No gVisor.' },
		}),
	).toBe('failed');
});
