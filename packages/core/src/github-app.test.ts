import { expect, test } from 'vitest';
import { github_app_paths, start_github_app } from './github-app.ts';

test('starting the App sends GitHub a manifest that returns to Werker’s own address, with a fresh state', () => {
	const input = {
		origin: 'http://localhost:5173',
		name: 'Werker (workspace)',
		description: 'What it is for',
	};

	const start = start_github_app(input);

	expect(start.action).toBe(
		`https://github.com/settings/apps/new?state=${start.state}`,
	);
	expect(start.state).toMatch(/^[\w-]{32}$/);
	expect(start_github_app(input).state).not.toBe(start.state);
	expect(JSON.parse(start.manifest)).toMatchObject({
		name: 'Werker (workspace)',
		url: 'http://localhost:5173',
		description: 'What it is for',
		redirect_url: `http://localhost:5173${github_app_paths.created}`,
		setup_url: `http://localhost:5173${github_app_paths.installed}`,
		public: false,
	});
});
