import type {
	AgentSnapshot,
	FactorySnapshot,
	PresetSnapshot,
	WorkflowSnapshot,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import { diff_lines, diff_versions } from './version-diff.ts';

const agent: AgentSnapshot = {
	name: 'Researcher',
	instructions: 'Find sources.\nCite each one.',
	task: 'Research the topic.',
	member: null,
};

test('diff_lines keeps shared lines and marks the rest', () => {
	expect(diff_lines('a\nb\nc', 'a\nx\nc\nd')).toEqual([
		{ kind: 'same', text: 'a' },
		{ kind: 'removed', text: 'b' },
		{ kind: 'added', text: 'x' },
		{ kind: 'same', text: 'c' },
		{ kind: 'added', text: 'd' },
	]);
});

test('diff_lines of an empty text adds or removes every line', () => {
	expect(diff_lines('', 'a\nb')).toEqual([
		{ kind: 'added', text: 'a' },
		{ kind: 'added', text: 'b' },
	]);
	expect(diff_lines('a', '')).toEqual([
		{ kind: 'removed', text: 'a' },
	]);
	expect(diff_lines('', '')).toEqual([]);
});

test('the same snapshot has no changes', () => {
	expect(diff_versions(agent, { ...agent })).toEqual([]);
});

test('an agent change names the field, with lines for a long text', () => {
	const changes = diff_versions(agent, {
		...agent,
		name: 'Analyst',
		instructions: 'Find sources.\nCite each one.\nBe brief.',
	});

	expect(changes).toEqual([
		{
			part: null,
			field: 'name',
			kind: 'changed',
			before: 'Researcher',
			after: 'Analyst',
			lines: null,
		},
		{
			part: null,
			field: 'instructions',
			kind: 'changed',
			before: agent.instructions,
			after: 'Find sources.\nCite each one.\nBe brief.',
			lines: [
				{ kind: 'same', text: 'Find sources.' },
				{ kind: 'same', text: 'Cite each one.' },
				{ kind: 'added', text: 'Be brief.' },
			],
		},
	]);
});

test("an agent's factory settings are compared", () => {
	const member = {
		factory_id: 'f',
		role: 'member' as const,
		responsibilities: 'Tests',
		model_id: 'a/one',
		allowed_tools: ['shell'],
	};

	const changes = diff_versions(
		{ ...agent, member },
		{
			...agent,
			member: { ...member, model_id: 'a/two', allowed_tools: [] },
		},
	);

	expect(
		changes.map(({ field, before, after }) => [field, before, after]),
	).toEqual([
		['model_id', 'a/one', 'a/two'],
		['allowed_tools', ['shell'], []],
	]);
});

const step = (name: string, agent_id = 'agent-1') => ({
	name,
	agent_id,
	instructions: `Do ${name}.`,
});

const workflow = (...steps: WorkflowSnapshot['steps']) => ({
	name: 'Report',
	description: '',
	steps,
});

test('a step added at the start does not mark the others as changed', () => {
	const changes = diff_versions(
		workflow(step('Research'), step('Write')),
		workflow(step('Plan'), step('Research'), step('Write')),
	);

	expect(changes).toEqual([
		{
			part: { kind: 'step', label: '1. Plan' },
			field: 'step',
			kind: 'added',
			before: null,
			after: 'Do Plan.',
			lines: null,
		},
	]);
});

test('a removed step, a moved step and a new agent are each reported', () => {
	const changes = diff_versions(
		workflow(step('Research'), step('Write'), step('Check')),
		workflow(step('Write', 'agent-2'), step('Research')),
		{ 'agent-1': 'Researcher', 'agent-2': 'Writer' },
	);

	expect(
		changes.map((change) => [
			change.part?.label,
			change.field,
			change.kind,
			change.before,
			change.after,
		]),
	).toEqual([
		['1. Write', 'position', 'changed', 2, 1],
		['1. Write', 'agent', 'changed', 'Researcher', 'Writer'],
		['2. Research', 'position', 'changed', 1, 2],
		['3. Check', 'step', 'removed', 'Do Check.', null],
	]);
});

test('a renamed step in the same place is a change, not a new step', () => {
	const changes = diff_versions(
		workflow(step('Research'), step('Write')),
		workflow(step('Research'), {
			...step('Write'),
			name: 'Draft',
		}),
	);

	expect(
		changes.map((change) => [change.field, change.kind]),
	).toEqual([['name', 'changed']]);
});

const factory: FactorySnapshot = {
	name: 'Docs team',
	description: '',
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	members: [
		{
			agent_id: 'lead',
			name: 'Lead',
			instructions: 'Coordinate.',
			role: 'lead',
			responsibilities: 'Coordinate.',
			model_id: 'a/one',
			allowed_tools: [],
		},
	],
};

test('a factory reports its settings and each member by name', () => {
	const changes = diff_versions(factory, {
		...factory,
		turn_limit: 10,
		listen: false,
		members: [
			{ ...factory.members[0]!, responsibilities: 'Lead the team.' },
			{
				...factory.members[0]!,
				agent_id: 'writer',
				name: 'Writer',
				role: 'member',
				responsibilities: 'Write.',
			},
		],
	});

	expect(
		changes.map((change) => [
			change.part?.label ?? null,
			change.field,
			change.kind,
		]),
	).toEqual([
		[null, 'turn_limit', 'changed'],
		[null, 'listen', 'changed'],
		['Lead', 'responsibilities', 'changed'],
		['Writer', 'member', 'added'],
	]);
});

test('a preset reset to the built-in shows what went back', () => {
	const edited: PresetSnapshot = {
		customised: true,
		name: 'Lead',
		instructions: 'Coordinate.',
		responsibilities: 'Coordinate.',
		model_id: 'a/one',
		allowed_tools: ['shell'],
	};

	const changes = diff_versions(edited, {
		...edited,
		customised: false,
		model_id: null,
		allowed_tools: null,
	});

	expect(changes.map((change) => change.field)).toEqual([
		'customised',
		'model_id',
		'allowed_tools',
	]);
});
