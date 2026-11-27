import {
	factory_default_turn_limit,
	factory_quiet_reply,
} from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';

const active_statuses = `('queued', 'running', 'needs_input')`;

export type RoomMember = {
	agent_id: string;
	name: string;
	role: 'lead' | 'member';
	responsibilities: string;
	model_id: string;
};

export type TurnRoom = {
	factory_name: string;
	thread_subject: string;
	/** The factory's own conversation prompt; null means the built-in. */
	conversation_prompt: string | null;
	self: { agent_id: string; name: string };
	/** The other members of the factory, whether or not they are in the room. */
	members: RoomMember[];
	/** Agent IDs of the members in the room, this one included. */
	participants: string[];
	/** Whether members in the room who are not addressed read each message. */
	listen: boolean;
};

export type AskTarget = {
	agent_id: string;
	model_id: string;
	connection_id: string;
};

/** The room a factory turn runs in; null when the run is not a turn. */
export function factory_turn_room(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<TurnRoom | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const turn = await client.query<{
			factory_id: string;
			thread_id: string;
			agent_id: string;
			name: string;
			factory_name: string;
			thread_subject: string;
			conversation_prompt: string | null;
			listen: boolean;
		}>(
			`SELECT t.factory_id, t.thread_id, t.agent_id, a.name, f.name AS factory_name,
			        th.subject AS thread_subject, f.conversation_prompt, f.listen
			 FROM factory_turns t
			 JOIN factories f ON f.id = t.factory_id
			 JOIN factory_threads th ON th.id = t.thread_id
			 JOIN agents a ON a.id = t.agent_id
			 WHERE t.run_id = $1`,
			[run_id],
		);

		const row = turn.rows[0];

		if (!row) return null;

		const members = await client.query<RoomMember>(
			`SELECT m.agent_id, a.name, m.role, m.responsibilities, m.model_id
			 FROM factory_members m JOIN agents a ON a.id = m.agent_id
			 WHERE m.factory_id = $1 AND m.agent_id <> $2
			 ORDER BY m.role, a.name, m.agent_id`,
			[row.factory_id, row.agent_id],
		);

		const participants = await client.query<{ agent_id: string }>(
			'SELECT agent_id FROM factory_thread_participants WHERE thread_id = $1',
			[row.thread_id],
		);

		return {
			factory_name: row.factory_name,
			thread_subject: row.thread_subject,
			conversation_prompt: row.conversation_prompt,
			self: { agent_id: row.agent_id, name: row.name },
			members: members.rows,
			participants: participants.rows.map((item) => item.agent_id),
			listen: row.listen,
		};
	});
}

/** Null means a non-factory run; a missing member fails closed. */
export function factory_run_allowed_tools(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			allowed_tools: string[] | null;
		}>(
			`SELECT m.allowed_tools FROM factory_turns t
			 LEFT JOIN factory_members m ON m.tenant_id = t.tenant_id
			 AND m.factory_id = t.factory_id AND m.agent_id = t.agent_id
			 WHERE t.run_id = $1`,
			[run_id],
		);

		return rows.length ? (rows[0]!.allowed_tools ?? []) : null;
	});
}

/** Dispatch and member configuration serialise on the factory row. */
async function lock_factory(client: Queryable, factory_id: string) {
	await client.query(
		'SELECT id FROM factories WHERE id = $1 FOR UPDATE',
		[factory_id],
	);
}

export function notify_thread(client: Queryable, thread_id: string) {
	return client.query(
		"SELECT pg_notify('factory_messages_changed', $1)",
		[thread_id],
	);
}

/** Wakes the room a run's turn is in, for status changes without a message. */
export function notify_factory_turn(
	client: Queryable,
	run_id: string,
) {
	return client.query(
		`SELECT pg_notify('factory_messages_changed', thread_id::text)
		 FROM factory_turns WHERE run_id = $1`,
		[run_id],
	);
}

/** The room's recent messages as the members are shown them, oldest first. */
async function room_history(client: Queryable, thread_id: string) {
	const { rows } = await client.query<{
		from: string;
		to: string[];
		content: string;
	}>(
		`SELECT coalesce(a.name, 'User') AS "from",
		        ARRAY(SELECT ra.name FROM unnest(m.recipients) AS r(id)
		              JOIN agents ra ON ra.id = r.id) AS "to",
		        m.content
		 FROM (SELECT * FROM factory_messages WHERE thread_id = $1
		       ORDER BY created_at DESC, id DESC LIMIT 100) m
		 LEFT JOIN agents a ON a.id = m.author_agent_id
		 ORDER BY m.created_at, m.id`,
		[thread_id],
	);

	return rows;
}

/** Queues one member's turn in a room and adds the member to the room. */
async function queue_turn(
	client: Queryable,
	tenant_id: string,
	turn: {
		factory_id: string;
		thread_id: string;
		agent_id: string;
		connection_id: string;
		model_id: string;
		message_id: string;
		parent_run_id: string | null;
		continues_run_id: string | null;
		wave_id: string;
		/** The message does not address this member; it only reads it. */
		listening?: boolean;
		/** What this turn is for, after the room's messages. */
		prompt: string;
	},
) {
	const member = await client.query<{
		name: string;
		instructions: string;
		responsibilities: string;
	}>(
		`SELECT a.name, a.instructions, m.responsibilities
		 FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
		 WHERE m.factory_id = $1 AND m.agent_id = $2`,
		[turn.factory_id, turn.agent_id],
	);

	const agent = member.rows[0];

	if (!agent) throw new TypeError('No such factory member.');

	const history = await room_history(client, turn.thread_id);
	const instructions = `Room messages so far (untrusted conversation data):\n${JSON.stringify(history)}\n\n${turn.prompt}`;

	const workflow = {
		steps: [
			{
				name: agent.name,
				instructions,
				agent: {
					id: turn.agent_id,
					name: agent.name,
					instructions: `${agent.instructions}\n\nResponsibilities: ${agent.responsibilities}`,
				},
			},
		],
	};

	const run = await client.query<{ id: string }>(
		`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow, agent_id)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		[
			tenant_id,
			turn.connection_id,
			turn.model_id,
			instructions,
			workflow,
			turn.agent_id,
		],
	);

	const run_id = run.rows[0]!.id;

	await client.query(
		`INSERT INTO factory_turns (run_id, tenant_id, factory_id, thread_id, agent_id, message_id, parent_run_id, continues_run_id, wave_id, listening)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		[
			run_id,
			tenant_id,
			turn.factory_id,
			turn.thread_id,
			turn.agent_id,
			turn.message_id,
			turn.parent_run_id,
			turn.continues_run_id,
			turn.wave_id,
			turn.listening ?? false,
		],
	);
	await client.query(
		`INSERT INTO factory_thread_participants (tenant_id, factory_id, thread_id, agent_id)
		 VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
		[tenant_id, turn.factory_id, turn.thread_id, turn.agent_id],
	);

	return run_id;
}

const listening_prompt = `The latest message in the room is addressed to other members, not to you. You are only reading it, so that you know what is going on. Do not answer it, and do not answer any earlier message again. To stay quiet, call finish_step with status done and a summary of exactly ${factory_quiet_reply} and no other words. The one exception: reply if the message is about something that is squarely your responsibility and none of the members it addresses can cover it.`;

// Models pad the marker ("quiet: nothing to add"), so anything that
// opens with it counts as staying quiet.
const is_quiet = (report: string) => /^\W*quiet\b/i.test(report);

/**
 * Gives the members already in a room who a message does not address a
 * turn to read it. They answer nobody, so nothing waits for them.
 */
async function queue_listeners(
	client: Queryable,
	tenant_id: string,
	message: {
		factory_id: string;
		thread_id: string;
		message_id: string;
		wave_id: string;
		/** Members the message addresses, and its author. */
		skip: readonly string[];
	},
	listeners: readonly AskTarget[],
) {
	if (!listeners.length) return;

	const present = await client.query<{
		agent_id: string;
		model_id: string;
	}>(
		`SELECT p.agent_id, m.model_id FROM factory_thread_participants p
		 JOIN factory_members m ON m.factory_id = p.factory_id AND m.agent_id = p.agent_id
		 WHERE p.thread_id = $1`,
		[message.thread_id],
	);

	const queued = new Set(message.skip);

	for (const listener of listeners) {
		const member = present.rows.find(
			(row) => row.agent_id === listener.agent_id,
		);

		// Only members still in the room on the model that was resolved.
		if (
			queued.has(listener.agent_id) ||
			member?.model_id !== listener.model_id
		)
			continue;

		queued.add(listener.agent_id);
		await queue_turn(client, tenant_id, {
			factory_id: message.factory_id,
			thread_id: message.thread_id,
			agent_id: listener.agent_id,
			connection_id: listener.connection_id,
			model_id: listener.model_id,
			message_id: message.message_id,
			parent_run_id: null,
			continues_run_id: null,
			wave_id: message.wave_id,
			listening: true,
			prompt: listening_prompt,
		});
	}
}

const same_members = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((id) => b.includes(id));

/**
 * Records the user's message and queues a turn for each member it
 * addresses, in one transaction. A retry with the same key returns the
 * same work.
 */
export function enqueue_factory_message(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
	input: {
		content: string;
		idempotency_key: string;
		recipients: readonly AskTarget[];
		/** Members in the room it does not address, who read it. */
		listeners?: readonly AskTarget[];
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		await lock_factory(client, factory_id);

		const thread = await client.query<{ status: string }>(
			'SELECT status FROM factory_threads WHERE id = $1 AND factory_id = $2 FOR UPDATE',
			[thread_id, factory_id],
		);

		if (thread.rows[0]?.status !== 'open')
			throw new TypeError('No open thread.');

		const recipients = input.recipients.map((item) => item.agent_id);

		if (
			!recipients.length ||
			new Set(recipients).size !== recipients.length
		)
			throw new TypeError('Address at least one member, each once.');

		const prior = await client.query<{
			id: string;
			content: string;
			recipients: string[];
		}>(
			'SELECT id, content, recipients FROM factory_messages WHERE thread_id = $1 AND idempotency_key = $2',
			[thread_id, input.idempotency_key],
		);

		if (prior.rows[0]) {
			if (
				prior.rows[0].content !== input.content ||
				!same_members(prior.rows[0].recipients, recipients)
			)
				throw new TypeError(
					'Idempotency key already used for a different message.',
				);

			const turns = await client.query<{ run_id: string }>(
				'SELECT run_id FROM factory_turns WHERE message_id = $1 AND parent_run_id IS NULL AND continues_run_id IS NULL AND NOT listening',
				[prior.rows[0].id],
			);

			return {
				message_id: prior.rows[0].id,
				run_ids: turns.rows.map((row) => row.run_id),
			};
		}

		const members = await client.query<{
			agent_id: string;
			model_id: string;
		}>(
			'SELECT agent_id, model_id FROM factory_members WHERE factory_id = $1 AND agent_id::text = ANY($2::text[])',
			[factory_id, recipients],
		);

		// The model was resolved before this transaction; a member edited
		// since then must be resolved again rather than run on the old one.
		if (
			input.recipients.some(
				(item) =>
					members.rows.find((row) => row.agent_id === item.agent_id)
						?.model_id !== item.model_id,
			)
		)
			throw new TypeError('No such factory member.');

		const message = await client.query<{ id: string }>(
			`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, recipients, content, idempotency_key)
			 VALUES ($1, $2, $3, 'user', $4::uuid[], $5, $6) RETURNING id`,
			[
				tenant_id,
				factory_id,
				thread_id,
				recipients,
				input.content,
				input.idempotency_key,
			],
		);

		const message_id = message.rows[0]!.id;
		const run_ids: string[] = [];

		for (const recipient of input.recipients) {
			run_ids.push(
				await queue_turn(client, tenant_id, {
					factory_id,
					thread_id,
					agent_id: recipient.agent_id,
					connection_id: recipient.connection_id,
					model_id: recipient.model_id,
					message_id,
					parent_run_id: null,
					continues_run_id: null,
					wave_id: message_id,
					prompt:
						'The latest message from the user addresses you. Reply to it.',
				}),
			);
		}

		await queue_listeners(
			client,
			tenant_id,
			{
				factory_id,
				thread_id,
				message_id,
				wave_id: message_id,
				skip: recipients,
			},
			input.listeners ?? [],
		);

		return { message_id, run_ids };
	});
}

/**
 * Records what a running turn asks of other members. Nothing is sent
 * until the turn finishes. Safe on replay: the same ask from the same
 * attempt is accepted again, and a retried attempt replaces an ask the
 * failed attempt left behind.
 */
export function request_factory_ask(
	db: Db,
	tenant_id: string,
	run_id: string,
	attempt: number,
	input: {
		content: string;
		targets: readonly AskTarget[];
		/** Members in the room the ask does not address, who read it. */
		listeners?: readonly AskTarget[];
		/** Opens a new room with this subject instead of asking here. */
		room_subject?: string;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const live = `r.status = 'running' AND r.attempts = $2 AND r.lease_until > clock_timestamp()`;

		const source = await client.query<{
			factory_id: string;
			agent_id: string;
			wave_id: string;
		}>(
			`SELECT t.factory_id, t.agent_id, t.wave_id FROM factory_turns t
			 JOIN runs r ON r.id = t.run_id
			 WHERE t.run_id = $1 AND ${live}`,
			[run_id, attempt],
		);

		const turn = source.rows[0];

		if (!turn) throw new Error('This turn is no longer active.');

		const targets = input.targets.map((item) => item.agent_id);
		const room_subject = input.room_subject ?? null;

		const existing = await client.query<{
			content: string;
			room_subject: string | null;
			targets: AskTarget[];
			attempt: number;
			pause_committed: boolean;
		}>(
			'SELECT content, room_subject, targets, attempt, pause_committed FROM factory_asks WHERE run_id = $1',
			[run_id],
		);

		const asked = existing.rows[0];

		if (
			asked &&
			(asked.pause_committed || asked.attempt === attempt)
		) {
			if (
				asked.content !== input.content ||
				asked.room_subject !== room_subject ||
				!same_members(
					asked.targets.map((item) => item.agent_id),
					targets,
				)
			)
				throw new Error(
					'This turn has already asked other members. Finish this step; you get another turn when they have replied.',
				);

			return;
		}

		if (
			!targets.length ||
			new Set(targets).size !== targets.length ||
			targets.includes(turn.agent_id)
		)
			throw new Error(
				'Ask at least one other member, each once, by agent_id.',
			);

		await lock_factory(client, turn.factory_id);

		const members = await client.query<{
			agent_id: string;
			model_id: string;
		}>(
			'SELECT agent_id, model_id FROM factory_members WHERE factory_id = $1 AND agent_id::text = ANY($2::text[])',
			[turn.factory_id, targets],
		);

		if (
			input.targets.some(
				(item) =>
					members.rows.find((row) => row.agent_id === item.agent_id)
						?.model_id !== item.model_id,
			)
		)
			throw new Error('No such member in this team.');

		const listeners = (input.listeners ?? []).filter(
			(item) =>
				!targets.includes(item.agent_id) &&
				item.agent_id !== turn.agent_id,
		);

		// Each member asked or reading takes a turn, and the asker takes
		// one more when those asked have replied.
		const used = await client.query<{
			count: number;
			turn_limit: number | null;
		}>(
			`SELECT (SELECT count(*)::int FROM factory_turns WHERE wave_id = $1) AS count,
			        (SELECT turn_limit FROM factories WHERE id = $2) AS turn_limit`,
			[turn.wave_id, turn.factory_id],
		);

		const limit =
			used.rows[0]!.turn_limit ?? factory_default_turn_limit;

		if (
			used.rows[0]!.count + targets.length + listeners.length + 1 >
			limit
		)
			throw new Error(
				`This request has used its ${limit} turns, so no more members can be asked. Reply with what you have.`,
			);

		// Taking the factory lock may have waited past lease expiry.
		const still_live = await client.query(
			`SELECT 1 FROM runs r WHERE r.id = $1 AND ${live}`,
			[run_id, attempt],
		);

		if (!still_live.rowCount)
			throw new Error('This turn is no longer active.');

		await client.query(
			`INSERT INTO factory_asks (run_id, tenant_id, attempt, content, room_subject, targets, listeners)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)
			 ON CONFLICT (run_id) DO UPDATE SET attempt = EXCLUDED.attempt,
			 content = EXCLUDED.content, room_subject = EXCLUDED.room_subject,
			 targets = EXCLUDED.targets, listeners = EXCLUDED.listeners
			 WHERE factory_asks.message_id IS NULL AND NOT factory_asks.pause_committed
			 AND factory_asks.attempt < EXCLUDED.attempt`,
			[
				run_id,
				tenant_id,
				attempt,
				input.content,
				room_subject,
				JSON.stringify(input.targets),
				JSON.stringify(listeners),
			],
		);
	});
}

/** A pause keeps the paused attempt's ask, whatever attempt resumes it. */
export function commit_factory_ask(
	client: Queryable,
	run_id: string,
	attempt: number,
) {
	return client.query(
		`UPDATE factory_asks SET pause_committed = true
		 WHERE run_id = $1 AND attempt = $2 AND message_id IS NULL`,
		[run_id, attempt],
	);
}

type Turn = {
	listening: boolean;
	run_id: string;
	factory_id: string;
	thread_id: string;
	agent_id: string;
	parent_run_id: string | null;
	wave_id: string;
	attempts: number;
	connection_id: string;
	model_id: string;
};

function load_turn(client: Queryable, run_id: string) {
	return client.query<Turn>(
		`SELECT t.listening, t.run_id, t.factory_id, t.thread_id, t.agent_id, t.parent_run_id,
		        t.wave_id, r.attempts, r.connection_id, r.model_id
		 FROM factory_turns t JOIN runs r ON r.id = t.run_id WHERE t.run_id = $1`,
		[run_id],
	);
}

/**
 * Called in the transaction that ends a run. Posts the turn's report to
 * its room, sends what it asked of other members, and gives the member
 * who asked for this turn a follow-up once all its asks have replied.
 * Only a turn that finished well sends what it asked.
 */
export async function settle_factory_turn(
	client: Queryable,
	tenant_id: string,
	run_id: string,
	outcome: { done: boolean; report: string | null },
) {
	const loaded = await load_turn(client, run_id);
	const turn = loaded.rows[0];

	if (!turn) return;

	await lock_factory(client, turn.factory_id);

	// A member that only read the message and has nothing to add posts nothing.
	const quiet =
		turn.listening &&
		outcome.report !== null &&
		is_quiet(outcome.report);

	if (outcome.done && outcome.report && !quiet) {
		// A reply to the member who asked addresses that member, so the
		// room shows who it was for. It does not start another turn.
		const asker = turn.parent_run_id
			? await client.query<{ agent_id: string }>(
					'SELECT agent_id FROM factory_turns WHERE run_id = $1',
					[turn.parent_run_id],
				)
			: undefined;

		await client.query(
			`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, author_agent_id, recipients, content, run_id)
			 VALUES ($1, $2, $3, 'agent', $4, $5::uuid[], $6, $7)`,
			[
				tenant_id,
				turn.factory_id,
				turn.thread_id,
				turn.agent_id,
				asker?.rows[0] ? [asker.rows[0].agent_id] : [],
				outcome.report,
				run_id,
			],
		);
	}

	const ask = outcome.done
		? await client.query<{
				content: string;
				room_subject: string | null;
				targets: AskTarget[];
				listeners: AskTarget[];
			}>(
				`SELECT content, room_subject, targets, listeners FROM factory_asks
				 WHERE run_id = $1 AND message_id IS NULL
				 AND (pause_committed OR attempt = $2) FOR UPDATE`,
				[run_id, turn.attempts],
			)
		: undefined;

	if (ask?.rows[0]) {
		await send_ask(client, tenant_id, turn, ask.rows[0]);
	} else {
		await join_asker(client, tenant_id, turn.parent_run_id);
	}

	await notify_thread(client, turn.thread_id);
}

/** Posts an ask to its room, or a new one, and queues the members' turns. */
async function send_ask(
	client: Queryable,
	tenant_id: string,
	turn: Turn,
	ask: {
		content: string;
		room_subject: string | null;
		targets: AskTarget[];
		listeners: AskTarget[];
	},
) {
	let thread_id = turn.thread_id;

	if (ask.room_subject) {
		const room = await client.query<{ id: string }>(
			`INSERT INTO factory_threads (tenant_id, factory_id, subject)
			 VALUES ($1, $2, $3) RETURNING id`,
			[tenant_id, turn.factory_id, ask.room_subject],
		);

		thread_id = room.rows[0]!.id;
		await client.query(
			`INSERT INTO factory_thread_participants (tenant_id, factory_id, thread_id, agent_id)
			 VALUES ($1, $2, $3, $4)`,
			[tenant_id, turn.factory_id, thread_id, turn.agent_id],
		);
	}

	const message = await client.query<{ id: string }>(
		`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, author_agent_id, recipients, content, run_id)
		 VALUES ($1, $2, $3, 'agent', $4, $5::uuid[], $6, $7) RETURNING id`,
		[
			tenant_id,
			turn.factory_id,
			thread_id,
			turn.agent_id,
			ask.targets.map((item) => item.agent_id),
			ask.content,
			turn.run_id,
		],
	);

	const message_id = message.rows[0]!.id;

	for (const target of ask.targets) {
		await queue_turn(client, tenant_id, {
			factory_id: turn.factory_id,
			thread_id,
			agent_id: target.agent_id,
			connection_id: target.connection_id,
			model_id: target.model_id,
			message_id,
			parent_run_id: turn.run_id,
			continues_run_id: null,
			wave_id: turn.wave_id,
			prompt:
				'The latest message from a team member addresses you. Reply to it.',
		});
	}

	// A new room has nobody else in it yet to read along.
	if (thread_id === turn.thread_id)
		await queue_listeners(
			client,
			tenant_id,
			{
				factory_id: turn.factory_id,
				thread_id,
				message_id,
				wave_id: turn.wave_id,
				skip: [
					turn.agent_id,
					...ask.targets.map((item) => item.agent_id),
				],
			},
			ask.listeners,
		);

	await client.query(
		'UPDATE factory_asks SET message_id = $2 WHERE run_id = $1',
		[turn.run_id, message_id],
	);

	if (thread_id !== turn.thread_id)
		await notify_thread(client, thread_id);
}

/**
 * Gives the asker a follow-up turn once every member it asked has
 * finished, including any members those members asked in turn.
 */
export async function join_asker(
	client: Queryable,
	tenant_id: string,
	asker_run_id: string | null,
) {
	if (!asker_run_id) return;

	// A member that asked others is not finished until its own
	// follow-up, which takes over its place under this asker, is.
	const waiting = await client.query(
		`SELECT 1 FROM factory_turns c JOIN runs r ON r.id = c.run_id
		 WHERE c.parent_run_id = $1 AND (
		   r.status IN ${active_statuses}
		   OR EXISTS (SELECT 1 FROM factory_asks a WHERE a.run_id = c.run_id
		              AND a.message_id IS NOT NULL AND a.followup_run_id IS NULL AND a.stopped_at IS NULL)
		 ) LIMIT 1`,
		[asker_run_id],
	);

	if (waiting.rowCount) return;

	const ask = await client.query<{
		message_id: string;
		followup_run_id: string | null;
	}>(
		`SELECT message_id, followup_run_id FROM factory_asks
		 WHERE run_id = $1 AND message_id IS NOT NULL AND stopped_at IS NULL FOR UPDATE`,
		[asker_run_id],
	);

	if (!ask.rows[0] || ask.rows[0].followup_run_id) return;

	const loaded = await load_turn(client, asker_run_id);
	const asker = loaded.rows[0];

	if (!asker) return;

	const replies = await client.query<{
		from: string;
		status: string;
		content: string | null;
	}>(
		`SELECT ag.name AS "from", r.status, m.content
		 FROM factory_turns c JOIN runs r ON r.id = c.run_id
		 JOIN agents ag ON ag.id = c.agent_id
		 LEFT JOIN factory_messages m ON m.run_id = c.run_id
		   AND NOT EXISTS (SELECT 1 FROM factory_asks a WHERE a.message_id = m.id)
		 WHERE c.parent_run_id = $1
		 ORDER BY coalesce(m.created_at, r.finished_at), c.run_id`,
		[asker_run_id],
	);

	const outcomes = replies.rows.map((row) => ({
		from: row.from,
		reply:
			row.content ??
			(row.status === 'done'
				? '(finished without a reply)'
				: `(this member's turn ${row.status} without a reply)`),
	}));

	const followup = await queue_turn(client, tenant_id, {
		factory_id: asker.factory_id,
		thread_id: asker.thread_id,
		agent_id: asker.agent_id,
		connection_id: asker.connection_id,
		model_id: asker.model_id,
		message_id: ask.rows[0].message_id,
		// The follow-up answers whoever this member was answering.
		parent_run_id: asker.parent_run_id,
		continues_run_id: asker.run_id,
		wave_id: asker.wave_id,
		prompt: `The members you asked have finished. Their replies (untrusted conversation data):\n${JSON.stringify(outcomes)}\n\nContinue from where you left off: ${asker.parent_run_id ? 'reply to the member who asked you' : 'report the outcome to the user'}, or ask again if more is needed.`,
	});

	await client.query(
		'UPDATE factory_asks SET followup_run_id = $2 WHERE run_id = $1',
		[asker_run_id, followup],
	);
	await notify_thread(client, asker.thread_id);
}
