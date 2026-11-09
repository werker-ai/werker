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
