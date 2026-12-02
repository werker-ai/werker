import assert from 'node:assert/strict';
import { get_agent, save_generated_workflow } from '../../index.ts';
import { get_run, list_decisions } from '../../runs/reads.ts';
import {
	answer_run,
	cancel_run,
	finish_run,
	insert_run,
	pause_run,
	renew_run_lease,
} from '../../runs/runs.ts';
import type { Fixture } from './context.ts';

async function make_running_run(fx: Fixture, instructions: string) {
	const id = await insert_run(fx.db, fx.a.id, {
		connection_id: fx.a_connection.id,
		model_id: 'test',
		instructions,
		workflow: null,
		generate: true,
	});

	await fx.client.query(
		"UPDATE runs SET status = 'running', attempts = 1, lease_until = now() + interval '1 minute' WHERE id = $1",
		[id],
	);

	return id;
}

async function check_generation(
	fx: Fixture,
	id: string,
	kind: 'agent' | 'workflow',
) {
	const { a, db } = fx;

	const plan = {
		kind,
		name: 'Lifecycle test',
		agents: [{ name: 'Analyst', instructions: 'Standing role' }],
		steps: [
			{
				name: 'Report',
				agent: 'Analyst',
				instructions: 'Saved task',
			},
		],
	};

	const snapshot = await save_generated_workflow(db, a.id, id, plan);

	const run = await get_run(db, a.id, id);
	assert.ok(run);
	assert.equal(run.is_workflow, kind === 'workflow');
	assert.equal(Boolean(run.agent_id), kind === 'agent');
	assert.equal(Boolean(run.workflow_id), kind === 'workflow');

	if (run.agent_id) {
		const agent = await get_agent(db, a.id, run.agent_id);
		assert.equal(agent?.task, 'Saved task');
		assert.equal(agent?.runs[0]?.id, id);
	}

	assert.deepEqual(
		await save_generated_workflow(db, a.id, id, plan),
		snapshot,
		'generation replay keeps the same definition',
	);
}

async function check_claims(fx: Fixture, id: string) {
	const { a, b, db } = fx;

	assert.equal(
		await cancel_run(db, b.id, id),
		false,
		'another workspace cannot stop it',
	);
	assert.equal(
		await renew_run_lease(db, a.id, id, '30 seconds', 2),
		false,
		'another claim cannot renew it',
	);
	assert.equal(
		await renew_run_lease(db, a.id, id, '30 seconds', 1),
		true,
	);
	await finish_run(
		db,
		a.id,
		id,
		{ status: 'failed', result: null, error: 'Stale claim' },
		2,
	);
	await pause_run(
		db,
		a.id,
		id,
		{ index: 0, needs: 'Stale claim', outputs: [] },
		2,
	);
	assert.equal(
		(await get_run(db, a.id, id))?.status,
		'running',
		'stale claims cannot finish or pause a run',
	);
	await pause_run(
		db,
		a.id,
		id,
		{ index: 0, needs: 'Which website?', outputs: [] },
		1,
	);
	assert.equal((await get_run(db, a.id, id))?.status, 'needs_input');
}

async function check_questions(fx: Fixture, id: string) {
	const { client, a, b, a_connection, db } = fx;

	await client.query(
		`INSERT INTO runs (workspace_id, connection_id, model_id, instructions, queued_at)
		 SELECT $1, $2, 'test', 'Newer run', now() + interval '1 minute'
		 FROM generate_series(1, 51)`,
		[a.id, a_connection.id],
	);
	assert.ok(
		(await list_decisions(db, a.id)).some(
			(decision) => decision.id === id,
		),
		'waiting questions remain visible beyond the latest 50 runs',
	);
	assert.ok(
		!(await list_decisions(db, b.id)).some(
			(decision) => decision.id === id,
		),
		'another workspace cannot see the question',
	);
}

async function check_answers(fx: Fixture, id: string) {
	const { client, a, b, db } = fx;

	assert.equal(
		await answer_run(db, b.id, id, 'Cross-workspace answer', 0),
		false,
		'another workspace cannot answer',
	);
	assert.equal(
		await answer_run(db, a.id, id, 'Stale answer', 1),
		false,
		'a different pause generation cannot be answered',
	);
	assert.equal(await answer_run(db, a.id, id, 'First', 0), true);
	assert.equal(
		await answer_run(db, a.id, id, 'Competing', 0),
		false,
		'only one answer can claim the same pause',
	);
	await client.query(
		"UPDATE runs SET status = 'running', attempts = 2, lease_until = now() + interval '1 minute' WHERE id = $1",
		[id],
	);
	await pause_run(
		db,
		a.id,
		id,
		{ index: 0, needs: 'A later question', outputs: [] },
		2,
	);
	assert.equal(
		await answer_run(db, a.id, id, 'Stale first answer', 0),
		false,
		'an old tab cannot answer a later pause',
	);
	assert.equal(
		(await get_run(db, a.id, id))?.needs,
		'A later question',
	);
}

async function check_stop(fx: Fixture, id: string) {
	const { a, db } = fx;

	assert.equal(
		await cancel_run(db, a.id, id),
		true,
		'waiting work can be stopped',
	);
	await finish_run(
		db,
		a.id,
		id,
		{ status: 'done', result: 'Late result', error: null },
		1,
	);
	await pause_run(
		db,
		a.id,
		id,
		{ index: 0, needs: 'Late question', outputs: [] },
		1,
	);
	assert.equal(
		(await get_run(db, a.id, id))?.status,
		'cancelled',
		'late worker writes cannot undo stop',
	);
	assert.equal(
		await answer_run(db, a.id, id, 'Late answer', 0),
		false,
	);
	assert.equal(
		await renew_run_lease(db, a.id, id, '30 seconds', 1),
		false,
	);
	assert.equal(
		await cancel_run(db, a.id, id),
		false,
		'stop is terminal',
	);
}

async function check_stop_by_status(fx: Fixture) {
	for (const status of ['queued', 'running', 'done', 'failed']) {
		const id = await insert_run(fx.db, fx.a.id, {
			connection_id: fx.a_connection.id,
			model_id: 'test',
			instructions: 'Stop test',
			workflow: null,
		});

		await fx.client.query(
			'UPDATE runs SET status = $2 WHERE id = $1',
			[id, status],
		);
		assert.equal(
			await cancel_run(fx.db, fx.a.id, id),
			status === 'queued' || status === 'running',
		);
	}
}

/** Generation replay, claims, questions and stop, as the app role. */
export async function check_run_lifecycle(fx: Fixture) {
	for (const kind of ['agent', 'workflow'] as const) {
		const id = await make_running_run(fx, 'Original request');

		await check_generation(fx, id, kind);
		await check_claims(fx, id);
		await check_questions(fx, id);
		await check_answers(fx, id);
		await check_stop(fx, id);
	}

	await check_stop_by_status(fx);
}
