import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { expect, test } from 'vitest';
import {
	propose_brief_tool,
	proposed_brief,
} from './propose-brief.ts';

type Execute = ReturnType<typeof propose_brief_tool>['execute'];

// SAFETY: propose_brief does not read the harness API.
const api = {} as Parameters<Execute>[1];

const proposal = {
	kind: 'workflow' as const,
	name: ' To-do app ',
	summary: ' Builds a to-do app and checks it. ',
	parts: [' Build the app ', ' ', 'Test it'],
	done: [' The app builds. '],
	assumed: [' Tasks are kept in the browser. '],
};

const brief = {
	kind: 'workflow',
	name: 'To-do app',
	summary: 'Builds a to-do app and checks it.',
	parts: ['Build the app', 'Test it'],
	done: ['The app builds.'],
	assumed: ['Tasks are kept in the browser.'],
};

test('a brief is trimmed, kept in the result, and ends the run', async () => {
	const result = await propose_brief_tool(false).execute(
		proposal,
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result.details).toEqual({ brief });
	expect(result.control).toEqual({ terminate: true });
});

test('what the result keeps is what proposed_brief reads back, newest last', () => {
	const entry = (name: string, is_error = false) => ({
		model: [
			{
				role: 'toolResult',
				toolName: 'propose_brief',
				isError: is_error,
				details: { brief: { ...brief, name } },
			},
		],
	});

	expect(proposed_brief([])).toBeUndefined();
	expect(
		proposed_brief([
			entry('Older'),
			entry('To-do app'),
			entry('Refused', true),
		]),
	).toEqual(brief);
});

test('a brief without what done means is refused', async () => {
	await expect(
		propose_brief_tool(false).execute(
			{ ...proposal, done: [] },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('Say what done means');
});

test('a team is briefed only where the run can make one', async () => {
	const team = { ...proposal, kind: 'factory' as const };

	await expect(
		propose_brief_tool(false).execute(team, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('A team cannot be created here');

	const result = await propose_brief_tool(true).execute(
		team,
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result.details).toEqual({
		brief: { ...brief, kind: 'factory' },
	});
});

test('a brief for something other than what the person chose is refused', async () => {
	const picked = {
		connections: [],
		agents: [],
		workflows: [],
		project: null,
		starter: null,
		kind: 'agent' as const,
		schedule: null,
	};

	await expect(
		propose_brief_tool(true, picked).execute(
			proposal,
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('The person chose what is made: an agent');

	const allowed = await propose_brief_tool(true, picked).execute(
		{ ...proposal, kind: 'agent' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(allowed.control).toEqual({ terminate: true });
});
