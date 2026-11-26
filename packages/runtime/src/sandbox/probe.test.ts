import { expect, test } from 'vitest';
import { can_probe } from './probe.ts';

test('nothing is probed without a sandbox host', () => {
	expect(
		can_probe({
			sandbox_adapter: 'docker-gvisor',
			sandbox_host: null,
			sandbox_key_set: false,
		}),
	).toBe(false);
});

test('a Docker host needs no key', () => {
	expect(
		can_probe({
			sandbox_adapter: 'docker-gvisor',
			sandbox_host: 'ssh://deploy@box',
			sandbox_key_set: false,
		}),
	).toBe(true);
});

test.each(['daytona', 'docker-cloud'] as const)(
	'%s is probed only once its key is saved',
	(sandbox_adapter) => {
		const settings = {
			sandbox_adapter,
			sandbox_host: 'https://provider.example',
		};

		expect(can_probe({ ...settings, sandbox_key_set: false })).toBe(
			false,
		);
		expect(can_probe({ ...settings, sandbox_key_set: true })).toBe(
			true,
		);
	},
);
