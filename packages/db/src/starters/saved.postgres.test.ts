import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
	get_factory,
	insert_factory,
} from '../factories/factories.ts';
import {
	delete_factory_starter,
	get_default_starter,
	get_factory_starter,
	insert_factory_starter,
	list_factory_starters,
	rename_factory_starter,
	update_factory_starter_content,
} from './saved.ts';
import { pg_test, test_database } from '../testing.ts';

const lead = {
	role: 'lead' as const,
	name: 'Editor',
	instructions: 'Coordinate the briefing.',
	responsibilities: 'Plans and reports.',
	model_id: 'big',
	allowed_tools: [],
};

const writer = {
	role: 'member' as const,
	name: 'Writer',
	instructions: 'Write the briefing.',
	responsibilities: 'Drafts.',
	model_id: 'small',
	allowed_tools: ['shell'],
};

const content = {
	teams: [{ name: 'Team', purpose: '' }],
	members: [lead, writer],
	conversation_prompt: 'Be brief.',
	turn_limit: 6,
	listen: false,
};

/** A starter's members as a new factory is given them. */
const as_members = (
	members: readonly (typeof lead | typeof writer)[],
) =>
	members.map(({ name, instructions, ...member }) => ({
		...member,
		agent: { name, instructions },
	}));

pg_test(
	'a starter is saved from a factory, updated, used for a new factory and deleted, per workspace',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[workspace, other],
			);

			// A factory built without a starter has none.
			const source = await insert_factory(db, workspace, {
				name: 'Briefings',
				description: 'Weekly briefings',
				members: as_members([lead, writer]),
			});

			expect(await get_factory(db, workspace, source)).toMatchObject({
				starter: null,
				conversation_prompt: null,
				listen: true,
			});

			// Saving it as a starter links it, so it can update it later.
			const starter_id = await insert_factory_starter(db, workspace, {
				name: 'Briefing team',
				description: 'Editor and writer',
				content,
				factory_id: source,
			});

			expect(await get_factory(db, workspace, source)).toMatchObject({
				starter: { id: starter_id, name: 'Briefing team' },
			});
			expect(
				await list_factory_starters(db, workspace),
			).toMatchObject([
				{
					id: starter_id,
					name: 'Briefing team',
					description: 'Editor and writer',
					...content,
					is_default: false,
				},
				{ name: 'New members', is_default: true },
			]);

			// A second starter saved from the same factory does not move the link.
			const second = await insert_factory_starter(db, workspace, {
				name: 'Another',
				description: '',
				content,
				factory_id: source,
			});

			expect(
				(await get_factory(db, workspace, source))?.starter?.id,
			).toBe(starter_id);

			// Another workspace neither sees nor changes it.
			expect(
				(await list_factory_starters(db, other)).map(({ id }) => id),
			).toEqual([(await get_default_starter(db, other)).id]);
			expect(
				await get_factory_starter(db, other, starter_id),
			).toBeUndefined();
			expect(
				await rename_factory_starter(db, other, starter_id, {
					name: 'Taken',
					description: '',
				}),
			).toBe(false);
			expect(
				await update_factory_starter_content(db, other, starter_id, {
					...content,
					members: [],
				}),
			).toBe(false);
			expect(
				await delete_factory_starter(db, other, starter_id),
			).toBeUndefined();

			// A factory created from the starter gets its own agents and settings.
			const created = await insert_factory(db, workspace, {
				name: 'Second team',
				description: '',
				members: as_members(content.members),
				settings: content,
				starter_id,
			});

			const factory = await get_factory(db, workspace, created);

			expect(factory).toMatchObject({
				starter: { id: starter_id },
				conversation_prompt: 'Be brief.',
				turn_limit: 6,
				listen: false,
			});
			// A starter does not carry a member's sandbox image: a
			// factory made from one starts on the default.
			expect(
				factory?.members.map(
					({
						id: _id,
						agent_id: _agent,
						sandbox_image: _image,
						team_id: _team,
						...m
					}) => m,
				),
			).toEqual([lead, writer]);
			// Its one team is the starter's; the lead is in none.
			expect(factory?.teams).toMatchObject([{ name: 'Team' }]);
			expect(factory?.members.map((m) => m.team_id)).toEqual([
				null,
				factory?.teams[0]?.id,
			]);

			// Updating the starter changes it, not the factory made from it.
			const improved = {
				...writer,
				instructions: 'Write it shorter.',
			};

			expect(
				await update_factory_starter_content(
					db,
					workspace,
					starter_id,
					{
						...content,
						members: [lead, improved],
						listen: true,
					},
				),
			).toBe(true);
			expect(
				await rename_factory_starter(db, workspace, starter_id, {
					name: 'Briefing team v2',
					description: '',
				}),
			).toBe(true);
			expect(
				await get_factory_starter(db, workspace, starter_id),
			).toMatchObject({
				name: 'Briefing team v2',
				members: [lead, improved],
				listen: true,
			});
			expect(
				(await get_factory(db, workspace, created))?.members[1]
					?.instructions,
			).toBe('Write the briefing.');

			// A starter of another workspace cannot be recorded on a factory.
			await expect(
				insert_factory(db, other, {
					name: 'Elsewhere',
					description: '',
					members: as_members([lead, writer]),
					starter_id,
				}),
			).rejects.toThrow(/foreign key/);

			// Deleting the starter keeps its factories and clears their link.
			expect(
				await delete_factory_starter(db, workspace, starter_id),
			).toBe('Briefing team v2');
			expect(await get_factory(db, workspace, created)).toMatchObject(
				{
					starter: null,
					members: [{ name: 'Editor' }, { name: 'Writer' }],
				},
			);
			expect(
				(await list_factory_starters(db, workspace)).map(
					({ id }) => id,
				),
			).toEqual([
				second,
				(await get_default_starter(db, workspace)).id,
			]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'every new workspace gets one default team, which cannot be deleted',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			// The workspace's creation made it: a lead and one specialist.
			const made = await get_default_starter(db, workspace);

			expect(made).toMatchObject({
				name: 'New members',
				is_default: true,
				teams: [{ name: 'Team', purpose: '' }],
				members: [
					{ role: 'lead', name: 'Factory lead', model_id: '' },
					{
						role: 'member',
						name: 'Unassigned specialist',
						allowed_tools: ['shell', 'classify'],
					},
				],
				conversation_prompt: null,
				turn_limit: null,
				listen: true,
			});

			// Only one default per workspace.
			const other_team = await insert_factory_starter(db, workspace, {
				name: 'Briefing team',
				description: '',
				content,
			});

			await expect(
				owner.query(
					'UPDATE factory_starters SET is_default = true WHERE id = $1',
					[other_team],
				),
			).rejects.toThrow(/factory_starters_default/);

			// It can be edited, but not deleted.
			expect(
				await update_factory_starter_content(db, workspace, made.id, {
					...content,
					members: [lead, writer],
				}),
			).toBe(true);
			await expect(
				delete_factory_starter(db, workspace, made.id),
			).rejects.toThrow('The default team cannot be deleted');
			expect(await get_default_starter(db, workspace)).toMatchObject({
				id: made.id,
				members: [{ name: 'Editor' }, { name: 'Writer' }],
			});

			// A workspace without one (its row removed by hand) is an error,
			// not a fallback.
			await owner.query(
				'DELETE FROM factory_starters WHERE workspace_id = $1',
				[workspace],
			);
			await expect(
				get_default_starter(db, workspace),
			).rejects.toThrow('The workspace has no default team.');
		} finally {
			await drop();
		}
	},
	30_000,
);
