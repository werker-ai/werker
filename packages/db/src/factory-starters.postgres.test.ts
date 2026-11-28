import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { get_factory, insert_factory } from './factories.ts';
import {
	delete_factory_starter,
	get_default_starter,
	get_factory_starter,
	insert_factory_starter,
	list_factory_starters,
	rename_factory_starter,
	update_factory_starter_content,
} from './factory-starters.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// The case creates and drops its own database on this port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT || '55440';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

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

integration(
	'a starter is saved from a factory, updated, used for a new factory and deleted, per tenant',
	async () => {
		const name = `factory_starters_${randomUUID().replaceAll('-', '')}`;

		const server = new pg.Pool({
			connectionString: database_url(
				local_owner_url(port),
				'postgres',
			),
		});

		await server.query(`CREATE DATABASE "${name}"`);

		const owner = new pg.Pool({
			connectionString: database_url(local_owner_url(port), name),
		});

		const db = create_db(database_url(local_app_url(port), name));

		try {
			await owner.query(schema);

			const tenant = randomUUID();
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[tenant, other],
			);

			// A factory built without a starter has none.
			const source = await insert_factory(db, tenant, {
				name: 'Briefings',
				description: 'Weekly briefings',
				members: as_members([lead, writer]),
			});

			expect(await get_factory(db, tenant, source)).toMatchObject({
				starter: null,
				conversation_prompt: null,
				listen: true,
			});

			// Saving it as a starter links it, so it can update it later.
			const starter_id = await insert_factory_starter(db, tenant, {
				name: 'Briefing team',
				description: 'Editor and writer',
				content,
				factory_id: source,
			});

			expect(await get_factory(db, tenant, source)).toMatchObject({
				starter: { id: starter_id, name: 'Briefing team' },
			});
			expect(await list_factory_starters(db, tenant)).toMatchObject([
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
			const second = await insert_factory_starter(db, tenant, {
				name: 'Another',
				description: '',
				content,
				factory_id: source,
			});

			expect(
				(await get_factory(db, tenant, source))?.starter?.id,
			).toBe(starter_id);

			// Another tenant neither sees nor changes it.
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
			const created = await insert_factory(db, tenant, {
				name: 'Second team',
				description: '',
				members: as_members(content.members),
				settings: content,
				starter_id,
			});

			const factory = await get_factory(db, tenant, created);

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
				await update_factory_starter_content(db, tenant, starter_id, {
					...content,
					members: [lead, improved],
					listen: true,
				}),
			).toBe(true);
			expect(
				await rename_factory_starter(db, tenant, starter_id, {
					name: 'Briefing team v2',
					description: '',
				}),
			).toBe(true);
			expect(
				await get_factory_starter(db, tenant, starter_id),
			).toMatchObject({
				name: 'Briefing team v2',
				members: [lead, improved],
				listen: true,
			});
			expect(
				(await get_factory(db, tenant, created))?.members[1]
					?.instructions,
			).toBe('Write the briefing.');

			// A starter of another tenant cannot be recorded on a factory.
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
				await delete_factory_starter(db, tenant, starter_id),
			).toBe('Briefing team v2');
			expect(await get_factory(db, tenant, created)).toMatchObject({
				starter: null,
				members: [{ name: 'Editor' }, { name: 'Writer' }],
			});
			expect(
				(await list_factory_starters(db, tenant)).map(({ id }) => id),
			).toEqual([second, (await get_default_starter(db, tenant)).id]);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);

integration(
	'every new tenant gets one default team, which cannot be deleted',
	async () => {
		const name = `default_starter_${randomUUID().replaceAll('-', '')}`;

		const server = new pg.Pool({
			connectionString: database_url(
				local_owner_url(port),
				'postgres',
			),
		});

		await server.query(`CREATE DATABASE "${name}"`);

		const owner = new pg.Pool({
			connectionString: database_url(local_owner_url(port), name),
		});

		const db = create_db(database_url(local_app_url(port), name));

		try {
			await owner.query(schema);

			const tenant = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[tenant],
			);

			// The tenant's creation made it: a lead and one specialist.
			const made = await get_default_starter(db, tenant);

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

			// Only one default per tenant.
			const other_team = await insert_factory_starter(db, tenant, {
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
				await update_factory_starter_content(db, tenant, made.id, {
					...content,
					members: [lead, writer],
				}),
			).toBe(true);
			await expect(
				delete_factory_starter(db, tenant, made.id),
			).rejects.toThrow('The default team cannot be deleted');
			expect(await get_default_starter(db, tenant)).toMatchObject({
				id: made.id,
				members: [{ name: 'Editor' }, { name: 'Writer' }],
			});

			// A tenant without one (its row removed by hand) is an error, not a fallback.
			await owner.query(
				'DELETE FROM factory_starters WHERE tenant_id = $1',
				[tenant],
			);
			await expect(get_default_starter(db, tenant)).rejects.toThrow(
				'The tenant has no default team.',
			);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
