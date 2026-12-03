import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { NeedState, PlanNeed } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { define_workflow_tool, needed_setup } from './workflow.ts';
import type { GeneratedWorkflowStore, Planning } from '../types.ts';

type Execute = ReturnType<typeof define_workflow_tool>['execute'];

// SAFETY: define_workflow does not read the harness API.
const api = {} as Parameters<Execute>[1];

const fake_store = () => ({
	save: vi.fn<GeneratedWorkflowStore['save']>(async () => {}),
	load: vi.fn<GeneratedWorkflowStore['load']>(async () => null),
	plan: vi.fn<GeneratedWorkflowStore['plan']>(async () => null),
	agents: vi.fn<GeneratedWorkflowStore['agents']>(async () => []),
});

/** Every need ready, or none: then each is missing a sandbox. */
const planning = (
	ready: boolean,
	time_zone: string | null = null,
	images: Planning['images'] = [],
): Planning => ({
	time_zone,
	connections: [],
	images,
	readiness: (needs: readonly PlanNeed[]): NeedState[] =>
		needs.map((need) =>
			ready
				? { ...need, ready }
				: { ...need, ready, missing: 'sandbox' },
		),
});

const work = {
	name: ' Daily check ',
	agents: [{ name: ' Checker ', instructions: ' Check the site. ' }],
	steps: [
		{
			name: ' Check ',
			agent: ' Checker ',
			method: ' Read the status endpoint. ',
			complete_when: ' Its status is in the summary. ',
		},
	],
	done: [' The site was checked. '],
};

const brief = { done: ['The site was checked.'], assumed: [] };

const define = (plan: Planning, args: Parameters<Execute>[0]) => {
	const store = fake_store();
	const tool = define_workflow_tool({ planning: plan, store });

	return {
		store,
		result: tool.execute(args, api, BACKGROUND_CONTEXT),
	};
};

test('what was defined is trimmed, given its defaults and saved', async () => {
	const { store, result } = define(planning(true), work);

	expect(await result).toEqual({
		output: [{ type: 'text', text: 'Saved 1 agents and 1 steps.' }],
		control: { terminate: true },
	});
	expect(store.save).toHaveBeenCalledExactlyOnceWith(
		{
			kind: 'workflow',
			name: 'Daily check',
			agents: [{ name: 'Checker', instructions: 'Check the site.' }],
			steps: [
				{
					name: 'Check',
					agent: 'Checker',
					instructions:
						'Read the status endpoint.\n\nDone when: Its status is in the summary.',
				},
			],
			schedule: null,
			needs: [],
			unsupported: [],
			sandbox_image: null,
		},
		{
			schedule: null,
			needs: [],
			unsupported: [],
			sandbox_image: null,
			brief,
		},
	);
});

test('a schedule gets 09:00 on Monday in the viewer’s time zone, and starts switched on', async () => {
	const { store, result } = define(planning(true, 'Europe/London'), {
		...work,
		kind: 'agent',
		schedule: { every: 'week' },
		needs: [
			{
				ability: 'web',
				hosts: [' Example.COM '],
				service: ' Slack ',
			},
		],
		unsupported: [{ part: 'delivery', what: ' email me ' }],
	});

	const schedule = {
		every: 'week',
		minute: 0,
		hour: 9,
		weekday: 1,
		time_zone: 'Europe/London',
	};

	const need = {
		ability: 'web',
		hosts: ['example.com'],
		connection: null,
		service: 'Slack',
	};

	const unsupported = [{ part: 'delivery', what: 'email me' }];

	await result;
	expect(store.save).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			kind: 'agent',
			schedule,
			needs: [need],
			unsupported,
		}),
		{
			schedule: { ...schedule, enabled: true },
			needs: [{ ...need, ready: true }],
			unsupported,
			sandbox_image: null,
			brief,
		},
	);
});

test('a schedule with no time zone known is in UTC, and a named one wins', async () => {
	const utc = define(planning(true), {
		...work,
		schedule: { every: 'day' },
	});

	const named = define(planning(true, 'Europe/London'), {
		...work,
		schedule: { every: 'day', hour: 7, time_zone: ' Asia/Tokyo ' },
	});

	await utc.result;
	await named.result;
	expect(utc.store.save.mock.calls[0]?.[0].schedule).toMatchObject({
		hour: 9,
		time_zone: 'UTC',
	});
	expect(named.store.save.mock.calls[0]?.[0].schedule).toMatchObject({
		hour: 7,
		time_zone: 'Asia/Tokyo',
	});
});

test('a plan with problems is refused with them and not saved', async () => {
	const { store, result } = define(planning(true), {
		...work,
		steps: [
			{
				name: 'Check',
				agent: 'Nobody',
				method: 'Inspect.',
				complete_when: 'Reported.',
			},
		],
	});

	await expect(result).rejects.toThrow('"Nobody"');
	expect(store.save).not.toHaveBeenCalled();
});

test('files with no sandbox and no shell is sent back to plan without files', async () => {
	const { store, result } = define(planning(false), {
		...work,
		needs: [{ ability: 'files' }],
	});

	await expect(result).rejects.toThrow(
		/^No sandbox is set up, so a step cannot keep files\./,
	);
	expect(store.save).not.toHaveBeenCalled();
});

test('a need that is not set up saves nothing and keeps what is lacking for needed_setup', async () => {
	const { store, result } = define(planning(false), {
		...work,
		needs: [{ ability: 'files' }, { ability: 'shell' }],
	});

	const lacking = {
		hosts: [],
		connection: null,
		service: null,
		ready: false,
		missing: 'sandbox',
	};

	const ended = await result;

	expect(ended).toEqual({
		output: [
			{
				type: 'text',
				text: 'Not saved: something the work needs is not set up. Creation waits for the person to set it up.',
			},
		],
		details: {
			setup: [
				{ ...lacking, ability: 'files' },
				{ ...lacking, ability: 'shell' },
			],
		},
		control: { terminate: true },
	});
	expect(store.save).not.toHaveBeenCalled();
	expect(
		needed_setup([
			{
				model: [
					{
						role: 'toolResult',
						toolName: 'define_workflow',
						isError: false,
						details: ended.details,
					},
				],
			},
		]),
	).toEqual([
		{ ...lacking, ability: 'files' },
		{ ...lacking, ability: 'shell' },
	]);
});

test('what is not set up is read from the newest define_workflow result', () => {
	const lacking = {
		ability: 'web' as const,
		hosts: ['example.com'],
		connection: null,
		service: null,
		ready: false,
		missing: 'sandbox' as const,
	};

	const result = (setup: object[]) => ({
		model: [
			{
				role: 'toolResult',
				toolCallId: 'call',
				toolName: 'define_workflow',
				content: [],
				isError: false,
				timestamp: 0,
				details: { setup },
			},
		],
	});

	expect(needed_setup([])).toBeUndefined();
	expect(
		needed_setup([result([{ ...lacking, missing: 'sandbox' }])]),
	).toEqual([lacking]);
});

const images: Planning['images'] = [
	{ image: 'node:22-alpine', is_default: true, contents: 'node 22' },
	{
		image: 'python:3.13-slim',
		is_default: false,
		contents: 'python',
	},
];

test('a listed image the plan picks is saved on the work and its plan', async () => {
	const { store, result } = define(planning(true, null, images), {
		...work,
		sandbox_image: ' Python:3.13-slim ',
	});

	await result;
	expect(store.save).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ sandbox_image: 'python:3.13-slim' }),
		expect.objectContaining({ sandbox_image: 'python:3.13-slim' }),
	);
});

test('picking the default image is the same as picking none', async () => {
	const { store, result } = define(planning(true, null, images), {
		...work,
		sandbox_image: 'node:22-alpine',
	});

	await result;
	expect(store.save).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ sandbox_image: null }),
		expect.objectContaining({ sandbox_image: null }),
	);
});

test('an image that is not listed is refused, naming those that are, and nothing is saved', async () => {
	const { store, result } = define(planning(true, null, images), {
		...work,
		sandbox_image: 'ubuntu:24.04',
	});

	await expect(result).rejects.toThrow(
		'ubuntu:24.04 is not an image a sandbox can start from. Choose one of: node:22-alpine, python:3.13-slim',
	);
	expect(store.save).not.toHaveBeenCalled();
});

test('a run without a sandbox refuses any image', async () => {
	const { store, result } = define(planning(true), {
		...work,
		sandbox_image: 'python:3.13-slim',
	});

	await expect(result).rejects.toThrow('This run has no sandbox');
	expect(store.save).not.toHaveBeenCalled();
});

const nothing_picked = {
	connections: [],
	agents: [],
	workflows: [],
	project: null,
	starter: null,
	kind: null,
	schedule: null,
};

test('the schedule the person picked is the one saved, whatever the generator gave', async () => {
	const schedule = {
		every: 'day',
		minute: 30,
		hour: 7,
		weekday: 1,
		time_zone: 'Europe/London',
	} as const;

	const { store, result } = define(
		{ ...planning(true), picked: { ...nothing_picked, schedule } },
		{ ...work, schedule: { every: 'week', hour: 12 } },
	);

	await result;
	expect(store.save).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ schedule }),
		expect.objectContaining({
			schedule: { ...schedule, enabled: true },
		}),
	);

	// Also when the generator gave none.
	const bare = define(
		{ ...planning(true), picked: { ...nothing_picked, schedule } },
		work,
	);

	await bare.result;
	expect(bare.store.save).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ schedule }),
		expect.anything(),
	);
});

test('a plan that ignores what the person picked is refused and nothing is saved', async () => {
	const picked = {
		...nothing_picked,
		kind: 'agent' as const,
		agents: [{ name: 'Link Checker', instructions: 'Checks links.' }],
		connections: [{ id: 'c-git', name: 'GitHub', search: false }],
	};

	const { store, result } = define(
		{ ...planning(true), picked },
		{ ...work, kind: 'workflow' },
	);

	await expect(result).rejects.toThrow(
		/The person chose what is made: an agent.*saved agent "Link Checker".*connected service "GitHub"/s,
	);
	expect(store.save).not.toHaveBeenCalled();
});
