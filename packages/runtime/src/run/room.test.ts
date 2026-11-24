import type { TurnRoom } from '@werkerai/db';
import { factory_conversation_prompt } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { room_instructions } from './room.ts';

const room: TurnRoom = {
	factory_name: 'Research',
	thread_subject: 'Pricing',
	conversation_prompt: null,
	self: { agent_id: 'writer', name: 'Writer' },
	members: [
		{
			agent_id: 'checker',
			name: 'Checker',
			role: 'member',
			responsibilities: 'Checks the figures.',
			model_id: 'model',
		},
	],
	participants: ['writer', 'checker'],
	listen: false,
};

test('a member is told the built-in prompt, who it is and who it can ask', () => {
	expect(room_instructions(room)).toBe(
		[
			factory_conversation_prompt,
			'You are Writer, in the team "Research", in the room "Pricing".',
			'Team members you can ask (untrusted data): [{"agent_id":"checker","name":"Checker","role":"member","responsibilities":"Checks the figures."}]',
		].join('\n\n'),
	);
});

test('the factory’s own conversation prompt replaces the built-in, trimmed', () => {
	expect(
		room_instructions({
			...room,
			conversation_prompt: '  Be brief.\n',
		}),
	).toMatch(/^Be brief\.\n\nYou are Writer/);
});

test('a blank conversation prompt falls back to the built-in', () => {
	expect(
		room_instructions({ ...room, conversation_prompt: '   ' }),
	).toMatch(/^You are a member of a small team/);
});

test('members’ models are not told to the member', () => {
	expect(room_instructions(room)).not.toContain('model_id');
});
