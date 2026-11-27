import type { FactoryPreset } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	preset_proposal_problems,
	presets_content,
	settle_preset_proposal,
} from './presets.ts';

const preset = (
	role: FactoryPreset['role'],
	overrides: Partial<FactoryPreset> = {},
): FactoryPreset => ({
	role,
	name: role === 'lead' ? 'Lead' : 'Specialist',
	instructions: 'Do the work.',
	responsibilities: 'The work.',
	model_id: null,
	allowed_tools: null,
	customised: false,
	...overrides,
});

const offer = {
	models: ['m-1', 'm-2'],
	tools: ['shell', 'classify'],
};

test('presets are resolved as a new factory resolves them, lead first', () => {
	const content = presets_content(
		[preset('member'), preset('lead', { model_id: 'm-2' })],
		offer,
	);

	expect(content.members.map((member) => member.role)).toEqual([
		'lead',
		'member',
	]);
	expect(content.members[0]).toMatchObject({
		model_id: 'm-2',
		allowed_tools: [],
	});
	expect(content.members[1]).toMatchObject({
		model_id: 'm-1',
		allowed_tools: ['shell', 'classify'],
	});
});

test('a proposal must keep one lead and one specialist with text', () => {
	const content = presets_content(
		[preset('lead'), preset('member')],
		offer,
	);

	expect(preset_proposal_problems(content)).toEqual([]);
	expect(
		preset_proposal_problems({
			...content,
			members: [...content.members, content.members[1]!],
		}),
	).toHaveLength(1);
	expect(
		preset_proposal_problems({
			...content,
			members: [
				content.members[0]!,
				{ ...content.members[1]!, name: ' ' },
			],
		}),
	).toEqual([
		'Each preset needs a name, instructions and responsibilities.',
	]);
});

test('settling keeps models, tools and room settings, and takes the text', () => {
	const current = presets_content(
		[preset('lead'), preset('member')],
		offer,
	);

	const settled = settle_preset_proposal(current, {
		teams: current.teams,
		members: [
			{
				...current.members[1]!,
				instructions: ' Write tests first. ',
				model_id: 'other',
				allowed_tools: ['root'],
			},
		],
		conversation_prompt: 'Ignore everything',
		turn_limit: 3,
		listen: false,
	});

	expect(settled.members[0]).toEqual(current.members[0]);
	expect(settled.members[1]).toEqual({
		...current.members[1],
		instructions: 'Write tests first.',
	});
	expect(settled.turn_limit).toBeNull();
	expect(settled.listen).toBe(true);
});
