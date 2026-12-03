import { expect } from 'vitest';
import { pg_test, test_database, test_run } from '../testing.ts';
import {
	DurableClaimLost,
	delete_finished_durable_state,
	durable_state,
	sweep_finished_durable_state,
} from './state.ts';

const conversation = (id: number, extra: { text?: string } = {}) => ({
	id,
	owner_conversation_id: null,
	owner_task_id: null,
	record: JSON.stringify({ id, ...extra }),
});

pg_test(
	'only the claim holding a run writes its state, and a later claim reads it',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);
			const first = durable_state(db, workspace_id, run_id, 1);

			await first.write((writes) =>
				writes.insert_conversation(conversation(2)),
			);

			await owner.query(
				'UPDATE runs SET attempts = 2 WHERE id = $1',
				[run_id],
			);

			await expect(
				first.write((writes) =>
					writes.insert_conversation(conversation(3)),
				),
			).rejects.toBeInstanceOf(DurableClaimLost);

			const second = durable_state(db, workspace_id, run_id, 2);

			expect(
				await second.read((reads) =>
					reads.record('conversations', 2),
				),
			).toEqual({ id: 2 });
			expect(
				await second.read((reads) =>
					reads.record('conversations', 3),
				),
			).toBeUndefined();

			// A stopped run is not claimed again: its claim still writes,
			// so Pi can record the abort.
			await owner.query(
				"UPDATE runs SET status = 'cancelled' WHERE id = $1",
				[run_id],
			);
			await second.write((writes) =>
				writes.insert_conversation(conversation(3)),
			);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'a record keeps a NUL and a lone surrogate',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);
			const state = durable_state(db, workspace_id, run_id, 1);
			const text = 'a\u0000b\ud800c';

			await state.write((writes) =>
				writes.insert_conversation(conversation(2, { text })),
			);

			expect(
				await state.read((reads) => reads.record('conversations', 2)),
			).toEqual({ id: 2, text });
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'state is deleted once its run has finished, by the worker or the sweep, and only seen in its workspace',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const waiting = await test_run(owner);
			const done = await test_run(owner);
			const left = await test_run(owner);

			for (const run of [waiting, done, left])
				await durable_state(
					db,
					run.workspace_id,
					run.run_id,
					1,
				).write((writes) =>
					writes.insert_conversation(conversation(2)),
				);

			// Another workspace sees none of it.
			expect(
				await durable_state(
					db,
					done.workspace_id,
					waiting.run_id,
					1,
				).read((reads) => reads.metadata()),
			).toBeUndefined();

			await owner.query(
				"UPDATE runs SET status = 'needs_input' WHERE id = $1",
				[waiting.run_id],
			);
			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = ANY($1)",
				[[done.run_id, left.run_id]],
			);

			expect(
				await delete_finished_durable_state(
					db,
					waiting.workspace_id,
					waiting.run_id,
				),
			).toBe(false);
			expect(
				await delete_finished_durable_state(
					db,
					done.workspace_id,
					done.run_id,
				),
			).toBe(true);
			expect(await sweep_finished_durable_state(db)).toBe(1);

			const { rows } = await owner.query<{ run_id: string }>(
				'SELECT run_id FROM durable.conversations',
			);

			expect(rows.map((row) => row.run_id)).toEqual([waiting.run_id]);

			// Deleting the run deletes its state.
			await owner.query('DELETE FROM runs WHERE id = $1', [
				waiting.run_id,
			]);
			expect(
				(await owner.query('SELECT 1 FROM durable.runs')).rowCount,
			).toBe(0);
		} finally {
			await drop();
		}
	},
	30_000,
);
