import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import {
	createRegistry,
	Harness,
	type EntryRecord,
} from '@earendil-works/pi-durable';
import { createCodemodeExtension } from '@earendil-works/pi-durable/codemode';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { models_for, type ConnectionRow } from './connections.ts';
import { APP_URL, create_pool, with_tenant } from './db.ts';
import {
	workflow_extension,
	WORKFLOW_TASK,
	type WorkflowInput,
	type WorkflowResult,
} from './workflow.ts';

const context = BACKGROUND_CONTEXT;
const LEASE = '30 seconds';
const LEASE_RENEW_MS = 10_000;
const FALLBACK_POLL_MS = 30_000;
const RUNS_DIR = new URL('../../../data/runs/', import.meta.url);
mkdirSync(RUNS_DIR, { recursive: true });

const pool = create_pool(APP_URL);
let draining = false;

type Claimed = {
	run_id: string;
	run_tenant_id: string;
	run_attempts: number;
};
type RunRow = ConnectionRow & {
	id: string;
	model_id: string;
	instructions: string;
	workflow: WorkflowInput | null;
};

function log(run_id: string, message: string) {
	console.log(
		`[${new Date().toISOString()}] run ${run_id.slice(0, 8)} ${message}`,
	);
}

/**
 * Logs a run event and stores it for live views. Writes are chained per
 * run so events keep their order.
 */
function recorder(tenant_id: string, run_id: string) {
	let chain = Promise.resolve();
	const record = (kind: string, text: string) => {
		log(
			run_id,
			kind === 'status' ? text : `${kind}: ${text.slice(0, 300)}`,
		);
		chain = chain
			.then(() =>
				with_tenant(pool, tenant_id, (client) =>
					client.query(
						`INSERT INTO run_events (run_id, tenant_id, kind, text)
						 VALUES ($1, $2, $3, $4)`,
						[run_id, tenant_id, kind, text],
					),
				),
			)
			.then(
				() => {},
				(error) => log(run_id, `event write failed: ${error}`),
			);
	};
	return { record, flushed: () => chain };
}

function text_of(entry: EntryRecord): string {
	return (entry.model ?? [])
		.flatMap((message) =>
			typeof message.content === 'string'
				? [message.content]
				: message.content.flatMap((part) =>
						part.type === 'text'
							? [part.text]
							: part.type === 'toolCall'
								? [
										`tool ${part.name}(${JSON.stringify(part.arguments).slice(0, 160)})`,
									]
								: [],
					),
		)
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim();
}

async function claim(): Promise<Claimed | null> {
	const { rows } = await pool.query<Claimed>(
		'SELECT * FROM claim_next_run($1::interval)',
		[LEASE],
	);
	return rows[0] ?? null;
}

async function execute(claimed: Claimed) {
	const { run_id, run_tenant_id: tenant_id, run_attempts } = claimed;
	const events = recorder(tenant_id, run_id);
	events.record('status', `claimed (attempt ${run_attempts})`);

	const renew = setInterval(() => {
		void with_tenant(pool, tenant_id, (client) =>
			client.query(
				`UPDATE runs SET lease_until = now() + $2::interval
				 WHERE id = $1 AND status = 'running'`,
				[run_id, LEASE],
			),
		).catch((error) => log(run_id, `lease renewal failed: ${error}`));
	}, LEASE_RENEW_MS);

	try {
		const run = await with_tenant(pool, tenant_id, async (client) => {
			const { rows } = await client.query<RunRow>(
				`SELECT r.id, r.model_id, r.instructions, r.workflow,
				        c.adapter, c.base_url, c.secret_ref
				 FROM runs r JOIN connections c ON c.id = r.connection_id
				 WHERE r.id = $1`,
				[run_id],
			);
			return rows[0];
		});
		if (!run) throw new Error('Run not visible to its tenant');

		const registry = createRegistry();
		registry.install(
			createCodemodeExtension({
				sandbox: new CodemodeSandbox({
					memoryLimitBytes: 256 * 1024 * 1024,
				}),
			}),
		);
		let harness_ref: Harness | undefined;
		const workflow = workflow_extension(
			() => harness_ref!,
			text_of,
			(kind, text) => events.record(kind, text),
		);
		registry.install(workflow.extension);
		const storage = await openNodeSqliteStorage(
			new URL(`${run_id}.sqlite`, RUNS_DIR).pathname,
		);
		const harness = await Harness.open(
			storage,
			{
				models: models_for(run),
				registry,
				onReport: (report) => log(run_id, `report ${report.kind}`),
			},
			context,
		);
		harness_ref = harness;
		try {
			const root = await harness.root(context, {
				agent: {
					model: { provider: run.adapter, modelId: run.model_id },
				},
			});

			const seen = new Set<EntryRecord['id']>();
			const show = (entries: readonly EntryRecord[]) => {
				for (const entry of entries) {
					if (seen.has(entry.id)) continue;
					seen.add(entry.id);
					const text = text_of(entry);
					if (text) events.record(entry.kind, text);
				}
			};
			const watch = await root.watch(context);
			show(watch.value.entries);
			watch.start(async (call) => {
				if (call.kind === 'value') show(call.value.entries);
			});

			if (run.workflow) {
				// Create the workflow task once; after a restart, find it.
				const task_id = await root.commit(async (tx) => {
					const existing = (
						await tx.scanTasks({ kind: WORKFLOW_TASK }, 1)
					).items[0];
					if (existing) return existing.id;
					return tx.createTask(workflow.Workflow, run.workflow!, {
						ownership: { kind: 'conversation' },
					});
				}, context);
				const settled = await harness.waitForTask(
					task_id as Parameters<
						typeof harness.waitForTask<WorkflowResult>
					>[0],
					context,
				);
				await watch.stop();
				const outcome = settled.state.outcome;
				if (outcome.status === 'completed') {
					const result = outcome.result.outputs
						.map((o) => `## ${o.name}\n${o.output}`)
						.join('\n\n');
					events.record('status', 'workflow done');
					await events.flushed();
					await finish(tenant_id, run_id, 'done', result, null);
				} else {
					const reason =
						outcome.status === 'failed'
							? outcome.error.message
							: outcome.status;
					events.record('status', `workflow failed: ${reason}`);
					await events.flushed();
					await finish(tenant_id, run_id, 'failed', null, reason);
				}
				return;
			}

			// The same request ID after a restart finds the same submission.
			const submission = await root.submit(
				{
					type: 'input',
					content: run.instructions,
					requestId: `run:${run_id}`,
				},
				context,
			);
			const settled = await submission.wait(context);
			await watch.stop();

			if (settled.status === 'done' && settled.type === 'input') {
				const page = await root.entries(
					{ minEntryId: settled.answer, maxEntryId: settled.answer },
					1,
					undefined,
					context,
				);
				const answer = page.items[0];
				const result = answer ? text_of(answer) : '';
				events.record('status', 'done');
				await events.flushed();
				await finish(tenant_id, run_id, 'done', result, null);
			} else {
				const reason =
					'reason' in settled
						? String(settled.reason)
						: settled.status;
				events.record('status', `failed: ${reason}`);
				await events.flushed();
				await finish(tenant_id, run_id, 'failed', null, reason);
			}
		} finally {
			await harness.close(context);
		}
	} catch (error) {
		const message =
			error instanceof Error ? error.message : String(error);
		events.record('status', `failed: ${message}`);
		await events.flushed();
		await finish(tenant_id, run_id, 'failed', null, message);
	} finally {
		clearInterval(renew);
		await events.flushed();
	}
}

async function finish(
	tenant_id: string,
	run_id: string,
	status: 'done' | 'failed',
	result: string | null,
	error: string | null,
) {
	await with_tenant(pool, tenant_id, (client) =>
		client.query(
			`UPDATE runs SET status = $2, result = $3, error = $4,
			        finished_at = now(), lease_until = NULL
			 WHERE id = $1`,
			[run_id, status, result, error?.slice(0, 2000) ?? null],
		),
	);
}

async function drain() {
	if (draining) return;
	draining = true;
	try {
		for (
			let claimed = await claim();
			claimed;
			claimed = await claim()
		) {
			await execute(claimed);
		}
	} finally {
		draining = false;
	}
}

// LISTEN needs its own session, not a pooled connection.
async function listen() {
	const client = new pg.Client({ connectionString: APP_URL });
	client.on('error', (error) =>
		console.warn(`listener error: ${error.message}`),
	);
	client.on('end', () => setTimeout(() => void listen(), 1_000));
	await client.connect();
	client.on('notification', () => void drain());
	await client.query('LISTEN runs_queued');
	console.log('worker listening on runs_queued');
	// Anything queued before this process started or while disconnected.
	await drain();
}

await listen();
setInterval(() => void drain(), FALLBACK_POLL_MS);
