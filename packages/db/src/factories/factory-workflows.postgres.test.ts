import { randomUUID } from 'node:crypto';
import { first_page } from '@werkerai/domain';
import { expect } from 'vitest';
import { pg_test, test_database } from '../testing.ts';
import { list_workflows_page } from '../workflows.ts';
import {
	delete_factory_workflow,
	insert_factory_workflow,
	list_factory_workflows,
} from './factory-workflows.ts';

pg_test(
	"a factory's workflow attachments: the requirement is the attachment's",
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

			const one = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const workflow = await one(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Editorial review', 'Reviews.') RETURNING id",
				[workspace],
			);

			const other_workflow = await one(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Foreign', '') RETURNING id",
				[other],
			);

			const factory = await one(
				"INSERT INTO factories (workspace_id, name) VALUES ($1, 'Team') RETURNING id",
				[workspace],
			);

			const other_factory = await one(
				"INSERT INTO factories (workspace_id, name) VALUES ($1, 'Other team') RETURNING id",
				[workspace],
			);

			// One workflow, two factories, different terms.
			await insert_factory_workflow(db, workspace, factory, {
				workflow_id: workflow,
				requirement: 'available',
			});
			await insert_factory_workflow(db, workspace, other_factory, {
				workflow_id: workflow,
				requirement: 'required',
				kind_of_work: 'every article it delivers',
				applies_when: 'before delivery',
			});

			const attached = await list_factory_workflows(
				db,
				workspace,
				factory,
			);

			expect(attached).toHaveLength(1);
			expect(attached[0]).toMatchObject({
				factory_id: factory,
				workflow_id: workflow,
				workflow_name: 'Editorial review',
				requirement: 'available',
				kind_of_work: '',
				applies_when: '',
			});

			const required = await list_factory_workflows(
				db,
				workspace,
				other_factory,
			);

			expect(required).toHaveLength(1);
			expect(required[0]).toMatchObject({
				factory_id: other_factory,
				workflow_id: workflow,
				requirement: 'required',
				kind_of_work: 'every article it delivers',
				applies_when: 'before delivery',
			});

			// Re-attaching the same workflow updates in place, not a second row.
			const same_id = await insert_factory_workflow(
				db,
				workspace,
				factory,
				{
					workflow_id: workflow,
					requirement: 'required',
					kind_of_work: 'a run of the factory',
				},
			);

			const after = await list_factory_workflows(
				db,
				workspace,
				factory,
			);

			expect(after).toHaveLength(1);
			expect(after[0]).toMatchObject({
				id: same_id,
				requirement: 'required',
				kind_of_work: 'a run of the factory',
				applies_when: '',
			});

			// Detaching removes only that factory's attachment.
			await delete_factory_workflow(db, workspace, factory, same_id!);

			expect(
				await list_factory_workflows(db, workspace, factory),
			).toEqual([]);
			expect(
				await list_factory_workflows(db, workspace, other_factory),
			).toHaveLength(1);

			// A workflow that is not this workspace's saved one attaches nothing.
			expect(
				await insert_factory_workflow(db, workspace, factory, {
					workflow_id: other_workflow,
					requirement: 'available',
				}),
			).toBeUndefined();
			expect(
				await list_factory_workflows(db, workspace, factory),
			).toEqual([]);

			// RLS: another workspace sees none of these attachments.
			expect(
				await list_factory_workflows(db, other, other_factory),
			).toEqual([]);
		} finally {
			await drop();
		}
	},
);

pg_test(
	'a required attachment must name the kind of work, an available one must not',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();

			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			const one = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const workflow = await one(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Review', '') RETURNING id",
				[workspace],
			);

			const factory = await one(
				"INSERT INTO factories (workspace_id, name) VALUES ($1, 'Team') RETURNING id",
				[workspace],
			);

			// The table's own check constraints, bypassing the app layer.
			await expect(
				owner.query(
					"INSERT INTO factory_workflows (workspace_id, factory_id, workflow_id, requirement, kind_of_work) VALUES ($1, $2, $3, 'required', '')",
					[workspace, factory, workflow],
				),
			).rejects.toThrow(/check constraint/);

			await expect(
				owner.query(
					"INSERT INTO factory_workflows (workspace_id, factory_id, workflow_id, requirement, kind_of_work) VALUES ($1, $2, $3, 'available', 'something')",
					[workspace, factory, workflow],
				),
			).rejects.toThrow(/check constraint/);

			// A workflow in another workspace cannot be attached (composite FK).
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'Two', $1::text, now())`,
				[other],
			);

			const foreign = await one(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Foreign', '') RETURNING id",
				[other],
			);

			await expect(
				owner.query(
					"INSERT INTO factory_workflows (workspace_id, factory_id, workflow_id, requirement, kind_of_work) VALUES ($1, $2, $3, 'available', '')",
					[workspace, factory, foreign],
				),
			).rejects.toThrow(/foreign key/);

			// Through the app role, an insert naming a workflow of another
			// workspace attaches nothing (the guard, plus RLS on the join).
			expect(
				await insert_factory_workflow(db, workspace, factory, {
					workflow_id: foreign,
					requirement: 'available',
				}),
			).toBeUndefined();
			expect(
				await list_factory_workflows(db, workspace, factory),
			).toEqual([]);
		} finally {
			await drop();
		}
	},
);

pg_test(
	'the picker finds a workflow beyond the first page, with page one attached',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();

			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			// More workflows than one page holds (the default is 50), so the
			// one we want sits on a later page.
			const names = Array.from(
				{ length: 60 },
				(_, index) =>
					`Workflow ${String(index + 1).padStart(2, '0')}`,
			);

			const ids: string[] = [];

			for (const name of names) {
				const { rows } = await owner.query<{ id: string }>(
					"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, $2, '') RETURNING id",
					[workspace, name],
				);

				ids.push(rows[0]!.id);
			}

			const factory = (
				await owner.query<{ id: string }>(
					"INSERT INTO factories (workspace_id, name) VALUES ($1, 'Team') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			// Attach every workflow on the first page; the picker filters
			// attached ones out of what it shows.
			for (const workflow_id of ids.slice(0, 50)) {
				await insert_factory_workflow(db, workspace, factory, {
					workflow_id,
					requirement: 'available',
				});
			}

			const attached = await list_factory_workflows(
				db,
				workspace,
				factory,
			);

			expect(attached).toHaveLength(50);

			// The picker searches where the workflows are stored, so a
			// search reaches the one on a later page.
			const target = names[59]!;

			const page = await list_workflows_page(db, workspace, {
				...first_page,
				search: target,
			});

			expect(page.rows.map((row) => row.name)).toEqual([target]);

			const found = page.rows.find((row) => row.name === target);
			expect(found).toBeDefined();
			// The one it finds is not among those already attached.
			expect(
				attached.some(
					(attachment) => attachment.workflow_id === found!.id,
				),
			).toBe(false);
		} finally {
			await drop();
		}
	},
);
