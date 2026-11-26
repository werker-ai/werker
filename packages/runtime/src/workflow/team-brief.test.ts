import type { TeamSetupContext } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { team_instructions, team_prompt } from './team-brief.ts';

const context: TeamSetupContext = {
	factory_name: 'Briefings',
	brief: 'Research competitors and write a weekly briefing.',
	lead: {
		name: 'Factory lead',
		responsibilities: 'Coordinate.',
		instructions: 'SECRET-LEAD-INSTRUCTIONS',
		tools: [],
	},
	specialists: [
		{
			name: 'Unassigned specialist',
			responsibilities: 'Do the work.',
			instructions: 'Carry out the work.',
			tools: ['shell'],
		},
	],
	added_tools: ['shell', 'classify'],
	min_specialists: 1,
	max_specialists: 4,
};

test('the brief gives the bounds and each member with the tools it may have', () => {
	const brief = team_instructions(context);

	expect(brief).toContain(
		'Choose how many specialists the work needs, from 1 to 4.',
	);
	expect(brief).toContain(
		'{"role":"lead","name":"Factory lead","responsibilities":"Coordinate.","may_have_tools":[]}',
	);
	expect(brief).toContain(
		'{"role":"specialist 1","name":"Unassigned specialist","responsibilities":"Do the work.","may_have_tools":["shell"]}',
	);
	expect(brief).toContain(
		'A specialist you add beyond those may have: shell, classify.',
	);
	expect(brief).toContain('You do not choose models');
	// The members' current instructions are not sent: they are rewritten.
	expect(brief).not.toContain('SECRET-LEAD-INSTRUCTIONS');
});

test('a team that cannot grow is told its exact size and no added tools', () => {
	const brief = team_instructions({
		...context,
		min_specialists: 1,
		max_specialists: 1,
	});

	expect(brief).toContain('The team has exactly 1 specialist.');
	expect(brief).not.toContain('A specialist you add');
});

test('the generator is given the team name and the brief as written', () => {
	expect(team_prompt(context)).toBe(
		'Team: Briefings\n\nWhat this team works on, as the person wrote it:\nResearch competitors and write a weekly briefing.',
	);
});

test('the images a member’s sandbox can start from are listed with how to pick one', () => {
	const brief = team_instructions(context, [
		{
			image: 'node:22-alpine',
			is_default: true,
			contents: 'Languages: node 22.1. Not installed: python3.',
		},
		{
			image: 'python:3.13-slim',
			is_default: false,
			contents: 'Languages: python3 3.13.1.',
		},
	]);

	expect(brief).toContain(
		'Each member with the shell works in a sandbox of its own.',
	);
	expect(brief).toContain(
		'- node:22-alpine (the default): Languages: node 22.1. Not installed: python3.',
	);
	expect(brief).toContain(
		'Set sandbox_image on each member that has the shell to the image that already has what the work needs',
	);
});

test('a team is told of no images where there are no sandboxes', () => {
	expect(team_instructions(context)).not.toContain('sandbox_image');
});
