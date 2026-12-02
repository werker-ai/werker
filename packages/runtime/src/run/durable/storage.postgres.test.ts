import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { registerStorageConformance } from '@earendil-works/pi-durable/testing';
import { DurableClaimLost, durable_state } from '@werkerai/db';
import {
	pg_test,
	test_database,
	test_run,
} from '@werkerai/db/testing';
import { describe, expect } from 'vitest';
import { open_durable_storage } from './storage.ts';

// Pi Durable's own Storage tests, on a run's state in Postgres.
registerStorageConformance(
	{ describe, expect, it: pg_test },
	'Postgres durable storage',
	async (use) => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);

			const storage = await open_durable_storage(
				durable_state(db, workspace_id, run_id, 1),
				BACKGROUND_CONTEXT,
			);

			try {
				await use(storage);
			} finally {
				await storage.close(BACKGROUND_CONTEXT);
			}
		} finally {
			await drop();
		}
	},
);

pg_test(
	'a run claimed again continues from its state, and the old claim can no longer commit',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);

			const first = await open_durable_storage(
				durable_state(db, workspace_id, run_id, 1),
				BACKGROUND_CONTEXT,
			);

			const id = await first.mintId<ConversationId>();
			const receipts: number[] = [];

			await first.commit(
				[[{ type: 'conversation', value: { id } }]],
				(index) => receipts.push(index),
				BACKGROUND_CONTEXT,
			);

			expect(receipts).toEqual([0]);

			await owner.query(
				'UPDATE runs SET attempts = 2 WHERE id = $1',
				[run_id],
			);

			const second = await open_durable_storage(
				durable_state(db, workspace_id, run_id, 2),
				BACKGROUND_CONTEXT,
			);

			expect(
				await second.conversation(id, BACKGROUND_CONTEXT),
			).toEqual({ id });
			expect(await second.mintId()).toBeGreaterThan(id);

			const late = await first.mintId<ConversationId>();

			await expect(
				first.commit(
					[[{ type: 'conversation', value: { id: late } }]],
					() => {},
					BACKGROUND_CONTEXT,
				),
			).rejects.toBeInstanceOf(DurableClaimLost);
			expect(
				await second.conversation(late, BACKGROUND_CONTEXT),
			).toBeUndefined();
		} finally {
			await drop();
		}
	},
	30_000,
);
