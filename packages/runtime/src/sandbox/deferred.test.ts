import type { Sandbox } from '@werkerai/connections';
import { describe, expect, it, vi } from 'vitest';
import { deferred_sandbox } from './deferred.ts';

function fake(name = 'werker-run-1') {
	return {
		name,
		refresh_grant: vi.fn(async () => {}),
		shell: vi.fn(async () => ({
			stdout: 'ok',
			stderr: '',
			exit_code: 0,
		})),
		read_file: vi.fn(async (path: string) => ({
			path,
			content: Buffer.from('x'),
		})),
		preview: vi.fn(async () => 'https://preview.example'),
		stop: vi.fn(async () => {}),
		destroy: vi.fn(async () => {}),
	} satisfies Sandbox;
}

describe('deferred_sandbox', () => {
	it('reads the image on the first command, once', async () => {
		const inner = fake();
		const image = vi.fn(async () => 'python:3.13-slim');
		const open = vi.fn(() => inner);

		const sandbox = deferred_sandbox(
			'run-1',
			image,
			open,
			'node:22-alpine',
		);

		expect(image).not.toHaveBeenCalled();
		expect(sandbox.name).toBe('run-1');

		await Promise.all([sandbox.shell('a'), sandbox.shell('b')]);
		await sandbox.read_file('out.txt', 10);

		expect(image).toHaveBeenCalledTimes(1);
		expect(open).toHaveBeenCalledTimes(1);
		expect(open).toHaveBeenCalledWith('python:3.13-slim');
		expect(inner.shell).toHaveBeenCalledTimes(2);
		expect(sandbox.name).toBe('werker-run-1');
	});

	it('reads the image again after it could not be read', async () => {
		const inner = fake();

		const image = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new Error('no database'))
			.mockResolvedValue('node:22-alpine');

		const sandbox = deferred_sandbox(
			'run-1',
			image,
			() => inner,
			'node:22-alpine',
		);

		await expect(sandbox.shell('a')).rejects.toThrow('no database');
		await sandbox.shell('a');

		expect(inner.shell).toHaveBeenCalledTimes(1);
	});

	it('deletes a sandbox it never used without reading the image', async () => {
		const inner = fake();
		const image = vi.fn(async () => 'python:3.13-slim');

		const sandbox = deferred_sandbox(
			'run-1',
			image,
			() => inner,
			'node:22-alpine',
		);

		await sandbox.stop();
		await sandbox.destroy();

		expect(image).not.toHaveBeenCalled();
		expect(inner.stop).not.toHaveBeenCalled();
		expect(inner.destroy).toHaveBeenCalledTimes(1);
	});

	it('gives a grant refreshed before first use to the sandbox', async () => {
		const inner = fake();

		const sandbox = deferred_sandbox(
			'run-1',
			async () => 'node:22-alpine',
			() => inner,
			'node:22-alpine',
		);

		const grant = { token: 't', connections: {} };

		await sandbox.refresh_grant(grant);
		expect(inner.refresh_grant).not.toHaveBeenCalled();

		await sandbox.shell('a');
		expect(inner.refresh_grant).toHaveBeenCalledWith(grant);

		await sandbox.refresh_grant(grant);
		expect(inner.refresh_grant).toHaveBeenCalledTimes(2);
	});
});
