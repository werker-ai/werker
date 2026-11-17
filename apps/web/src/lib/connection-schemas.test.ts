import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
	connection_schema,
	managed_connection_input,
} from './connection-schemas.js';

const parse = (input: v.InferInput<typeof connection_schema>) =>
	managed_connection_input(v.parse(connection_schema, input));

describe('connection form input', () => {
	it('preserves model onboarding with only adapter and private key fields', () => {
		expect(
			parse({ adapter: 'openai', _key: ' synthetic-key ' }),
		).toEqual({
			adapter: 'openai',
			name: 'openai',
			key: 'synthetic-key',
			config: {},
		});
	});

	it('maps GitHub repository scope and trims metadata', () => {
		expect(
			parse({
				adapter: 'github',
				name: ' Source ',
				_key: 'synthetic-token',
				repositories: 'owner/one, owner/two\nother/repo',
			}),
		).toEqual({
			adapter: 'github',
			name: 'Source',
			key: 'synthetic-token',
			config: {
				repositories: ['owner/one', 'owner/two', 'other/repo'],
			},
		});
		expect(
			parse({ adapter: 'github', _key: 'synthetic-token' }).config,
		).toEqual({ repositories: [] });
	});

	it.each(['http', 'mcp'])(
		'supports bearer, header and no authentication for %s',
		(adapter) => {
			const base = {
				adapter,
				base_url: 'https://service.invalid/api',
			};

			expect(
				parse({ ...base, _key: 'synthetic-token' }).config,
			).toEqual({ auth: 'bearer' });
			expect(
				parse({
					...base,
					auth: 'header',
					header_name: 'X-Api-Key',
					_key: 'synthetic-key',
				}).config,
			).toEqual({ auth: 'header', header_name: 'X-Api-Key' });
			expect(parse({ ...base, auth: 'none' })).not.toHaveProperty(
				'key',
			);
		},
	);

	it('maps an optional HTTP test path and ignores it for other adapters', () => {
		const input = {
			adapter: 'http',
			base_url: 'https://api.invalid/v1',
			_key: 'synthetic-key',
			check_path: ' /users/@me ',
		};

		expect(parse(input).config).toEqual({
			auth: 'bearer',
			check_path: '/users/@me',
		});
		expect(parse({ ...input, check_path: '' }).config).toEqual({
			auth: 'bearer',
		});
		expect(parse({ ...input, adapter: 'mcp' }).config).toEqual({
			auth: 'bearer',
		});
	});

	it('omits a blank replacement key but sends a new key when provided', () => {
		const base = {
			id: 'connection',
			adapter: 'anthropic',
			name: 'Writer',
		};

		expect(parse({ ...base, _key: '' })).toEqual({
			id: 'connection',
			adapter: 'anthropic',
			name: 'Writer',
			config: {},
		});
		expect(parse({ ...base, _key: 'replacement' }).key).toBe(
			'replacement',
		);
	});

	it('ignores settings belonging to another adapter', () => {
		expect(
			parse({
				adapter: 'openai',
				_key: 'synthetic-key',
				auth: 'header',
				header_name: 'X-Key',
				repositories: 'owner/repo',
			}).config,
		).toEqual({});
		expect(
			parse({
				adapter: 'http',
				base_url: 'https://service.invalid',
				auth: 'none',
				header_name: 'X-Key',
				repositories: 'owner/repo',
			}).config,
		).toEqual({ auth: 'none' });
	});

	it.each([
		{ adapter: 'openai' },
		{ adapter: 'github', auth: 'none' },
		{ adapter: 'http', auth: 'none' },
		{
			adapter: 'mcp',
			base_url: 'https://service.invalid',
			auth: 'header',
			_key: 'synthetic-key',
		},
		{
			adapter: 'github',
			_key: 'synthetic-token',
			repositories: 'not-a-repo',
		},
		{ adapter: 'http', auth: 'none', base_url: 'file:///etc/passwd' },
		{
			adapter: 'http',
			auth: 'none',
			base_url: 'https://user:password@service.invalid',
		},
	])('rejects incomplete or invalid input %#', (input) => {
		expect(v.safeParse(connection_schema, input).success).toBe(false);
	});
});
