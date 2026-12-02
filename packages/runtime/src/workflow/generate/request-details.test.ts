import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { expect, test } from 'vitest';
import { asked_details, request_details } from './request-details.ts';

// SAFETY: request_details does not read the harness API.
const api = {} as Parameters<typeof request_details.execute>[1];

test('the details asked for are trimmed and kept in the result, which ends the run', async () => {
	const result = await request_details.execute(
		{
			kind: 'agent',
			details: [
				{
					label: ' Site ',
					question: ' Which site should it check? ',
					example: ' example.com ',
				},
				{
					label: 'Depth',
					question: 'How deep should it go?',
					recommended: ' Top-level pages ',
					options: [' Every page ', ' '],
				},
			],
		},
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result).toEqual({
		output: [
			{
				type: 'text',
				text: 'Asked. Creation waits for the answers.',
			},
		],
		details: {
			kind: 'agent',
			questions: [
				{
					label: 'Site',
					question: 'Which site should it check?',
					example: 'example.com',
					recommended: null,
					options: [],
				},
				{
					label: 'Depth',
					question: 'How deep should it go?',
					example: null,
					recommended: 'Top-level pages',
					options: ['Every page'],
				},
			],
		},
		control: { terminate: true },
	});
});

test('what the result keeps is what asked_details reads back', async () => {
	const result = await request_details.execute(
		{ details: [{ label: 'Site', question: 'Which site?' }] },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(
		asked_details([
			{
				model: [
					{
						role: 'toolResult',
						toolName: 'request_details',
						isError: false,
						details: result.details,
					},
				],
			},
		]),
	).toEqual({
		kind: null,
		questions: [
			{
				label: 'Site',
				question: 'Which site?',
				example: null,
				recommended: null,
				options: [],
			},
		],
	});
});

test('asking for nothing is refused with the problem', async () => {
	await expect(
		request_details.execute({ details: [] }, api, BACKGROUND_CONTEXT),
	).rejects.toThrow(/\S/);
});

test('the details asked for are read from the newest request_details result', () => {
	const result = (label: string, is_error = false) => ({
		id: label,
		conversationId: 'c',
		kind: 'pi.tool',
		model: [
			{
				role: 'toolResult',
				toolCallId: label,
				toolName: 'request_details',
				content: [],
				isError: is_error,
				timestamp: 0,
				details: {
					questions: [{ label, question: 'Which?', example: null }],
				},
			},
		],
	});

	expect(asked_details([])).toBeUndefined();
	expect(
		asked_details([
			result('First'),
			result('Second'),
			result('Refused', true),
		]),
	).toEqual({
		kind: null,
		questions: [
			{ label: 'Second', question: 'Which?', example: null },
		],
	});
});

test('offered answers with problems are refused', async () => {
	await expect(
		request_details.execute(
			{
				details: [
					{
						label: 'Depth',
						question: 'How deep?',
						recommended: 'Shallow',
						options: ['shallow'],
					},
				],
			},
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('offers the same answer twice');
});
