import type { FactoryPreset } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { starting_team } from './factory.ts';

const preset = (
	role: FactoryPreset['role'],
	allowed_tools: string[] | null,
): FactoryPreset => ({
	role,
	name: role,
	instructions: 'Work.',
	responsibilities: `${role} responsibilities`,
	model_id: 'other/model',
	allowed_tools,
	customised: allowed_tools !== null,
});

test('a described team starts as the lead and one specialist on the run’s model', () => {
	const team = starting_team(
		[preset('lead', null), preset('member', null)],
		'openai/luna',
		['shell', 'classify'],
	);

	expect(team).toEqual([
		{
			agent_id: 'preset:lead',
			role: 'lead',
			responsibilities: 'lead responsibilities',
			model_id: 'openai/luna',
			allowed_tools: [],
		},
		{
			agent_id: 'preset:member',
			role: 'member',
			responsibilities: 'member responsibilities',
			model_id: 'openai/luna',
			allowed_tools: ['shell', 'classify'],
		},
	]);
});

test('a preset’s own tools are kept only where the tenant offers them', () => {
	const [lead, member] = starting_team(
		[preset('lead', ['classify']), preset('member', ['shell'])],
		'openai/luna',
		['classify'],
	);

	expect(lead?.allowed_tools).toEqual(['classify']);
	expect(member?.allowed_tools).toEqual([]);
});
