import { expect, test } from 'vitest';
import type { RuntimeConnection } from '../tools/service-tools.ts';
import { provider_git_connections } from './open.ts';

const connection = (
	id: string,
	adapter: string,
	config: RuntimeConnection['config'] = {},
): RuntimeConnection => ({
	id,
	adapter,
	name: id,
	key: `${id}-key`,
	config,
});

const app = { id: 7, slug: 'werker-test' };

test('a sandbox whose provider holds the GitHub token gets only the App connection, never a personal token', () => {
	expect(
		provider_git_connections([
			connection('token', 'github'),
			connection('app', 'github', { app }),
			connection('api', 'http'),
		]).map((granted) => granted.id),
	).toEqual(['app']);
});

test('with two App connections the sandbox gets neither, rather than a guess', () => {
	expect(
		provider_git_connections([
			connection('first', 'github', { app }),
			connection('second', 'github', { app: { ...app, id: 8 } }),
		]),
	).toEqual([]);
});
