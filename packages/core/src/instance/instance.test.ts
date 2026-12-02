import { expect, test } from 'vitest';
import { check_instance_settings } from './instance.ts';

test('cleans hosts and the allowlist', () => {
	expect(
		check_instance_settings({
			sandbox_host: '  ssh://me@box ',
			sandbox_allowed_hosts: [
				' Registry.npmjs.org',
				'',
				'.example.com',
			],
		}),
	).toEqual({
		sandbox_host: 'ssh://me@box',
		sandbox_allowed_hosts: ['registry.npmjs.org', '.example.com'],
	});
	expect(check_instance_settings({ sandbox_host: ' ' })).toEqual({
		sandbox_host: null,
	});
});

test('refuses values that cannot work', () => {
	expect(() =>
		check_instance_settings({ sandbox_host: 'box' }),
	).toThrow(/ssh:\/\//);
	expect(() =>
		check_instance_settings({ sandbox_max_running: 0 }),
	).toThrow(/whole number/);
	expect(() => check_instance_settings({ sandbox_cpus: -1 })).toThrow(
		/above 0/,
	);
	expect(() =>
		check_instance_settings({
			sandbox_allowed_hosts: ['http://x.com'],
		}),
	).toThrow(/not a host name/);
});

test('Daytona runs at its own address, never an operator’s host', () => {
	expect(
		check_instance_settings({
			sandbox_adapter: 'daytona',
			sandbox_host: ' https://app.daytona.io/api ',
		}),
	).toEqual({
		sandbox_adapter: 'daytona',
		sandbox_host: 'https://app.daytona.io/api',
	});
	expect(() =>
		check_instance_settings({
			sandbox_adapter: 'daytona',
			sandbox_host: 'ssh://me@box',
		}),
	).toThrow(/app\.daytona\.io/);
	// A Docker host is still never an https address.
	expect(() =>
		check_instance_settings({
			sandbox_adapter: 'docker-gvisor',
			sandbox_host: 'https://app.daytona.io/api',
		}),
	).toThrow(/ssh:\/\//);
});

test('Docker cloud runs at its own address, not Daytona’s', () => {
	expect(
		check_instance_settings({
			sandbox_adapter: 'docker-cloud',
			sandbox_host: 'https://connect.docker.com/sandboxes',
		}),
	).toEqual({
		sandbox_adapter: 'docker-cloud',
		sandbox_host: 'https://connect.docker.com/sandboxes',
	});
	expect(() =>
		check_instance_settings({
			sandbox_adapter: 'docker-cloud',
			sandbox_host: 'https://app.daytona.io/api',
		}),
	).toThrow(/connect\.docker\.com/);
});

test('an open network is for hosted sandboxes only', () => {
	expect(
		check_instance_settings({
			sandbox_adapter: 'docker-cloud',
			sandbox_network: 'open',
		}),
	).toMatchObject({ sandbox_network: 'open' });

	expect(() =>
		check_instance_settings({
			sandbox_adapter: 'docker-gvisor',
			sandbox_network: 'open',
		}),
	).toThrow(/hosted sandboxes only/);
	// Without the provider named, it cannot be known to be hosted.
	expect(() =>
		check_instance_settings({ sandbox_network: 'open' }),
	).toThrow(/hosted sandboxes only/);
});
