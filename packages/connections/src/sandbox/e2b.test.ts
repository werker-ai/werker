import { expect, test, vi } from 'vitest';
import { e2b, e2b_network, template_for } from './e2b.ts';
import type { SandboxSettings } from './types.ts';

const settings: SandboxSettings = {
	image: 'python:3.13-slim',
	cpus: 2,
	memory_mb: 2048,
	pids_limit: null,
	network: 'none',
	allowed_hosts: [],
};

const mapping = {
	image: settings.image,
	cpus: 2,
	memory_mb: 2048,
	template: 'python-small',
};

test('a template matches the selected image and both limits, including unset limits', () => {
	const raw = JSON.stringify([
		mapping,
		{ ...mapping, cpus: null, memory_mb: null, template: 'default' },
	]);

	expect(template_for(settings, raw)).toBe('python-small');
	expect(
		template_for({ ...settings, cpus: null, memory_mb: null }, raw),
	).toBe('default');

	for (const change of [
		{ cpus: 1 },
		{ memory_mb: 4096 },
		{ image: 'alpine' },
	]) {
		expect(() =>
			template_for({ ...settings, ...change }, raw),
		).toThrow(/WERKER_E2B_TEMPLATES/);
	}
});

test('invalid or ambiguous mappings fail before creating a sandbox', () => {
	for (const raw of [
		undefined,
		'{',
		'{}',
		JSON.stringify([mapping, mapping]),
		JSON.stringify([{ ...mapping, template: ' ' }]),
	]) {
		expect(() => template_for(settings, raw)).toThrow(
			/WERKER_E2B_TEMPLATES/,
		);
	}
});

test('offline and empty allowlists stay offline and open never exposes public ports', () => {
	expect(e2b_network(settings).allowInternetAccess).toBe(false);
	expect(
		e2b_network({ ...settings, network: 'gateway' })
			.allowInternetAccess,
	).toBe(false);
	expect(
		e2b_network({
			...settings,
			network: 'gateway',
			allowed_hosts: ['.example.org', 'api.example.net'],
		}),
	).toEqual({
		allowInternetAccess: true,
		network: {
			allowPublicTraffic: false,
			denyOut: ['0.0.0.0/0'],
			allowOut: ['example.org', '*.example.org', 'api.example.net'],
		},
	});
	expect(e2b_network({ ...settings, network: 'open' })).toEqual({
		allowInternetAccess: true,
		network: { allowPublicTraffic: false },
	});
});

test('an unused sandbox needs no key and a cancelled command never starts it', async () => {
	const on_change = vi.fn();

	const sandbox = e2b.open({
		host: { base_url: null, key: null },
		settings,
		grant: null,
		workspace_id: 'workspace',
		run_id: 'run',
		on_change,
	});

	await sandbox.stop();
	await expect(
		sandbox.shell('pwd', AbortSignal.abort()),
	).rejects.toMatchObject({ name: 'AbortError' });
	await expect(sandbox.shell('pwd')).rejects.toThrow(/E2B API key/);
	expect(on_change).not.toHaveBeenCalled();
});
