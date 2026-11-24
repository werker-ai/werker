import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';
import { asked_details, request_details } from './request-details.ts';

// SAFETY: request_details does not read the harness API.
const api = {} as ToolExecutionApi<{
	questions: {
		label: string;
		question: string;
		example: string | null;
	}[];
}>;

test('the details asked for are trimmed and kept in the result, which ends the run', async () => {
	const result = await request_details.execute(
		{
			details: [
				{
					label: ' Site ',
					question: ' Which site should it check? ',
					example: ' example.com ',
				},
				{ label: 'File', question: 'Which file holds the figures?' },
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
			questions: [
				{
					label: 'Site',
					question: 'Which site should it check?',
					example: 'example.com',
				},
				{
					label: 'File',
					question: 'Which file holds the figures?',
					example: null,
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
	).toEqual([
		{ label: 'Site', question: 'Which site?', example: null },
	]);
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
	).toEqual([{ label: 'Second', question: 'Which?', example: null }]);
});
