import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import type { Db } from '../client/client.ts';
import {
	get_factory,
	insert_factory,
	insert_factory_thread,
	list_factory_threads,
} from '../factories/factories.ts';
import { pg_test, test_database } from '../testing.ts';
import { update_factory_teams, type TeamsEdit } from './edit.ts';

/** A fresh database for one case, dropped afterwards. */
async function with_database(
	run: (owner: pg.Pool, db: Db) => Promise<void>,
) {
	const { owner, db, drop } = await test_database();

	try {
		await run(owner, db);
	} finally {
		await drop();
	}
}

const member = (name: string, role: 'lead' | 'member') => ({
	agent: { name, instructions: `Be ${name}.` },
	role,
	responsibilities: `${name}'s work.`,
	model_id: 'small',
});

pg_test(
	'teams are created, renamed, swapped and removed in one edit each, with a version',
	() =>
		with_database(async (owner, db) => {
			const workspace = randomUUID();

			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			const factory_id = await insert_factory(db, workspace, {
				name: 'Shop',
				description: '',
				members: [
					member('Head', 'lead'),
					member('Bob', 'member'),
					member('Wes', 'member'),
				],
			});

			const before = (await get_factory(db, workspace, factory_id))!;

			const agent = (name: string) =>
				before.members.find((each) => each.name === name)!.agent_id;

			const [head, bob, wes] = ['Head', 'Bob', 'Wes'].map(agent);
			const first = before.teams[0]!.id;

			// Two teams: Backend (Bob leads, Wes) and a new Frontend with a
			// new lead, Fay.
			const split: TeamsEdit = {
				teams: [
					{ id: first, name: 'Backend', purpose: 'APIs.' },
					{ id: null, name: 'Frontend', purpose: 'Pages.' },
				],
				members: [
					{ agent_id: head!, role: 'lead', team: null },
					{ agent_id: bob!, role: 'team_lead', team: 0 },
					{ agent_id: wes!, role: 'member', team: 0 },
					{
						agent_id: null,
						role: 'team_lead',
						team: 1,
						agent: { name: 'Fay', instructions: 'Lead pages.' },
						responsibilities: 'Pages.',
						model_id: 'small',
						allowed_tools: ['shell'],
					},
				],
			};

			expect(
				await update_factory_teams(db, workspace, factory_id, split, {
					source: 'user',
					reason: 'Split in two',
				}),
			).toBe(true);

			const two = (await get_factory(db, workspace, factory_id))!;
			const second = two.teams[1]!.id;

			expect(two.teams).toMatchObject([
				{ id: first, name: 'Backend', purpose: 'APIs.', position: 0 },
				{ name: 'Frontend', purpose: 'Pages.', position: 1 },
			]);
			// Members by team, each team's lead first.
			expect(
				two.members.map(({ name, role, team_id }) => [
					name,
					role,
					team_id,
				]),
			).toEqual([
				['Head', 'lead', null],
				['Bob', 'team_lead', first],
				['Wes', 'member', first],
				['Fay', 'team_lead', second],
			]);

			const room = await insert_factory_thread(
				db,
				workspace,
				factory_id,
				'Pages',
				second,
			);

			// Swap the names and Backend's lead in one edit: no transient
			// clash of names or of leads.
			const fay = two.members.find(
				(each) => each.name === 'Fay',
			)!.agent_id;

			expect(
				await update_factory_teams(db, workspace, factory_id, {
					teams: [
						{ id: first, name: 'Frontend', purpose: '' },
						{ id: second, name: 'Backend', purpose: '' },
					],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
						{ agent_id: wes!, role: 'team_lead', team: 0 },
						{ agent_id: fay, role: 'team_lead', team: 1 },
					],
				}),
			).toBe(true);
			expect(
				(await get_factory(db, workspace, factory_id))!.teams.map(
					(team) => team.name,
				),
			).toEqual(['Frontend', 'Backend']);

			// Leaving a member out is refused and changes nothing.
			await expect(
				update_factory_teams(db, workspace, factory_id, {
					teams: [{ id: first, name: 'Team', purpose: '' }],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
					],
				}),
			).rejects.toThrow('changed while you edited');

			// Back to one team: the second's room becomes the leads'.
			expect(
				await update_factory_teams(db, workspace, factory_id, {
					teams: [{ id: first, name: 'Team', purpose: '' }],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
						{ agent_id: wes!, role: 'member', team: 0 },
						{ agent_id: fay, role: 'member', team: 0 },
					],
				}),
			).toBe(true);

			const one = (await get_factory(db, workspace, factory_id))!;

			expect(one.teams).toMatchObject([{ id: first, name: 'Team' }]);
			expect(
				one.members.every((each) => each.role !== 'team_lead'),
			).toBe(true);
			expect(
				(await list_factory_threads(db, workspace, factory_id)).find(
					(thread) => thread.id === room,
				)?.team_id,
			).toBeNull();

			// Each edit is a version whose snapshot has the teams.
			const { rows } = await owner.query<{
				version: number;
				reason: string | null;
				snapshot: {
					teams: { name: string }[];
					members: { name: string; team?: string }[];
				};
			}>(
				`SELECT version, reason, snapshot FROM definition_versions
				 WHERE entity_type = 'factory' AND entity_id = $1 ORDER BY version`,
				[factory_id],
			);

			expect(rows.map((row) => row.version)).toEqual([1, 2, 3, 4]);
			expect(rows[1]?.reason).toBe('Split in two');
			expect(
				rows[1]?.snapshot.teams.map((team) => team.name),
			).toEqual(['Backend', 'Frontend']);
			expect(
				rows[1]?.snapshot.members.map(({ name, team }) => [
					name,
					team,
				]),
			).toEqual([
				['Head', undefined],
				['Bob', 'Backend'],
				['Wes', 'Backend'],
				['Fay', 'Frontend'],
			]);
		}),
	60_000,
);
