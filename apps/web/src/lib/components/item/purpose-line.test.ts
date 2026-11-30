import { expect, test } from 'vitest';
import { agent_line, workflow_line } from './purpose-line.ts';

test('an agent is described by the first sentence of its role', () => {
	expect(
		agent_line(
			'You are a careful website auditor. Discover sitemap coverage.',
			'Perform this audit once.',
		),
	).toBe('Careful website auditor');
	expect(agent_line('You coordinate requests.', '')).toBe(
		'Coordinate requests',
	);
	expect(
		agent_line('Report new releases from official sources.', ''),
	).toBe('Report new releases from official sources');
});

test('a sentence is not cut inside a version or an address', () => {
	expect(
		agent_line('Use Node.js 22 on werker.cloud. Then stop.', ''),
	).toBe('Use Node.js 22 on werker.cloud');
});

test('an agent with no role is described by its task', () => {
	expect(agent_line('', 'Report what is new:\n- Svelte')).toBe(
		'Report what is new',
	);
});

test('a generated workflow is described by its steps, one made by hand by its description', () => {
	const steps = [{ name: 'List issues' }, { name: 'Suggest labels' }];

	expect(
		workflow_line({
			description: 'Make a workflow with two separate steps.',
			source_run_id: 'run',
			steps,
		}),
	).toBe('List issues → Suggest labels');
	expect(
		workflow_line({
			description: 'Finds news.',
			source_run_id: null,
			steps,
		}),
	).toBe('Finds news.');
});
