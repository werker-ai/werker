import { createHmac } from 'node:crypto';
import { expect, test } from 'vitest';
import { sandbox_grant } from './grant.ts';

const master_key = Buffer.alloc(32, 1);
const expires_at = Date.parse('2026-11-24T10:00:30.000Z');

const github = {
	id: 'github',
	adapter: 'github',
	name: 'GitHub',
	base_url: null,
	config: { repositories: ['owner/selected'] },
	key: 'github-key',
};

test('the token depends only on the master key, workspace and run, so a restart grants the same one', () => {
	const grant = sandbox_grant(master_key, 'workspace', 'run', []);

	expect(grant).toEqual({
		token: createHmac('sha256', master_key)
			.update('werker.sandbox:workspace:run')
			.digest('hex'),
		connections: {},
	});
	expect(
		sandbox_grant(master_key, 'workspace', 'run', []).token,
	).toBe(grant.token);
	expect(
		sandbox_grant(master_key, 'workspace', 'other', []).token,
	).not.toBe(grant.token);
	expect(
		sandbox_grant(master_key, 'other', 'run', []).token,
	).not.toBe(grant.token);
});

test('a connection is granted by its ID at the origin of its own base URL', () => {
	expect(
		sandbox_grant(master_key, 'workspace', 'run', [
			{
				id: 'model',
				adapter: 'openai',
				base_url: 'https://models.example.com/v1',
				key: 'model-key',
			},
		]).connections,
	).toEqual({
		model: { origin: 'https://models.example.com', key: 'model-key' },
	});
});

test('a connection with no base URL and an adapter with no known origin is not granted', () => {
	expect(
		sandbox_grant(master_key, 'workspace', 'run', [
			{
				id: 'model',
				adapter: 'no-such-adapter',
				base_url: null,
				key: 'model-key',
			},
		]).connections,
	).toEqual({});
});

test('a GitHub connection is granted its API and Git for its repositories until the expiry', () => {
	expect(
		sandbox_grant(
			master_key,
			'workspace',
			'run',
			[],
			[github],
			expires_at,
		).connections,
	).toEqual({
		github: {
			origin: 'https://api.github.com',
			key: 'github-key',
			git: {
				origin: 'https://github.com',
				repositories: ['owner/selected'],
				expires_at,
			},
		},
	});
});

test('a GitHub connection with no key is not granted, and one with no repositories is granted none', () => {
	const { key: _key, ...keyless } = github;

	expect(
		sandbox_grant(
			master_key,
			'workspace',
			'run',
			[],
			[keyless, { ...github, id: 'second', config: {} }],
			expires_at,
		).connections,
	).toEqual({
		second: {
			origin: 'https://api.github.com',
			key: 'github-key',
			git: {
				origin: 'https://github.com',
				repositories: [],
				expires_at,
			},
		},
	});
});
