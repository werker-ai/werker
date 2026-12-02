import type {
	Factory,
	FactoryStarterContent,
	StarterSnapshot,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import { diff_versions } from '../versions/diff.ts';
import {
	diff_starter_content,
	match_members,
	starter_drift,
} from './diff.ts';

const lead = {
	role: 'lead' as const,
	name: 'Editor',
	instructions: 'Plan the docs.',
	responsibilities: 'Plans.',
	model_id: 'a/one',
	allowed_tools: [],
};

const writer = {
	role: 'member' as const,
	name: 'Writer',
	instructions: 'Write pages.',
	responsibilities: 'Writes.',
	model_id: 'a/one',
	allowed_tools: ['shell', 'classify'],
};

const starter: FactoryStarterContent = {
	teams: [{ name: 'Team', purpose: '' }],
	members: [lead, writer],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
};

test('the same team has no changes', () => {
	expect(diff_starter_content(starter, starter)).toEqual([]);
	expect(
		diff_starter_content(starter, {
			...starter,
			members: [
				lead,
				{ ...writer, allowed_tools: ['classify', 'shell'] },
			],
		}),
	).toEqual([]);
});

test('room settings come first, then members by name', () => {
	const changes = diff_starter_content(starter, {
		teams: starter.teams,
		members: [lead, { ...writer, model_id: 'a/two' }],
		conversation_prompt: 'Be brief.',
		turn_limit: 8,
		listen: false,
	});

	expect(
		changes.map(({ part, field }) => [part?.label ?? null, field]),
	).toEqual([
		[null, 'turn_limit'],
		[null, 'listen'],
		[null, 'conversation_prompt'],
		['Writer', 'model_id'],
	]);
	expect(changes[3]).toMatchObject({
		kind: 'changed',
		before: 'a/one',
		after: 'a/two',
	});
});

test('a renamed member is matched by its place within its role', () => {
	const changes = diff_starter_content(starter, {
		...starter,
		members: [lead, { ...writer, name: 'Author' }],
	});

	expect(changes).toEqual([
		{
			part: { kind: 'member', label: 'Author' },
			field: 'name',
			kind: 'changed',
			before: 'Writer',
			after: 'Author',
			lines: null,
		},
	]);
});

test('members added and removed are whole', () => {
	const reviewer = {
		...writer,
		name: 'Reviewer',
		responsibilities: 'Reviews.',
	};

	const added = diff_starter_content(starter, {
		...starter,
		members: [lead, writer, reviewer],
	});

	expect(added).toEqual([
		{
			part: { kind: 'member', label: 'Reviewer' },
			field: 'member',
			kind: 'added',
			before: null,
			after: 'Reviews.',
			lines: null,
		},
	]);

	const removed = diff_starter_content(
		{ ...starter, members: [lead, writer, reviewer] },
		starter,
	);

	expect(removed).toMatchObject([
		{ field: 'member', kind: 'removed', before: 'Reviews.' },
	]);
});

test('members are matched by name before place', () => {
	expect(
		match_members(
			[lead, writer, { ...writer, name: 'Checker' }],
			[
				lead,
				{ ...writer, name: 'Checker' },
				{ ...writer, name: 'New' },
			],
		),
	).toEqual([0, 2, -1]);
	// A lead is never matched with a member by place.
	expect(
		match_members(
			[lead, writer],
			[{ ...writer, name: 'Boss', role: 'lead' }],
		),
	).toEqual([0]);
	expect(
		match_members([writer], [{ ...lead, name: 'Boss' }]),
	).toEqual([-1]);
});

test('drift is from the starter to the factory now', () => {
	const factory: Factory = {
		id: 'f',
		name: 'Docs',
		description: '',
		brief: null,
		conversation_prompt: null,
		turn_limit: 5,
		listen: true,
		starter: { id: 's', name: 'Docs team' },
		teams: [{ id: 't1', name: 'Team', purpose: '', position: 0 }],
		members: [
			{
				id: 'm2',
				agent_id: 'a2',
				...writer,
				team_id: 't1',
				instructions: 'Write short pages.',
			},
			{ id: 'm1', agent_id: 'a1', ...lead, team_id: null },
		],
	};

	expect(
		starter_drift(starter, factory).map((change) => change.field),
	).toEqual(['turn_limit', 'instructions']);
});

test('a starter version shows its name and its team', () => {
	const before: StarterSnapshot = {
		name: 'Docs team',
		description: 'Writes docs.',
		...starter,
	};

	const after: StarterSnapshot = {
		...before,
		name: 'Docs crew',
		members: [lead, { ...writer, responsibilities: 'Writes pages.' }],
	};

	expect(
		diff_versions(before, after).map(({ part, field }) => [
			part?.label ?? null,
			field,
		]),
	).toEqual([
		[null, 'name'],
		['Writer', 'responsibilities'],
	]);
});
