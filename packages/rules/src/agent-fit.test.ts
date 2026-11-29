import { agent_fit_request, fitting_agents } from '@werkerai/rules';
import { expect, test } from 'vitest';

const agent = (name: string) => ({
	name,
	instructions: `Role of ${name}.`,
});

test('asks about the request and the agent role only', () => {
	expect(
		agent_fit_request('Write a haiku.', agent('Poet')),
	).toMatchObject({
		state: {
			request: 'Write a haiku.',
			agent: { name: 'Poet', role: 'Role of Poet.' },
		},
		questions: { fits: { type: 'bool' } },
	});
});

test('drops only the clear noes', () => {
	const agents = ['yes', 'band', 'none', 'no', 'edge'].map(agent);

	expect(
		fitting_agents(agents, [0.9, 0.5, null, 0.1, 0.3]).map(
			(each) => each.name,
		),
	).toEqual(['yes', 'band', 'none']);
});
