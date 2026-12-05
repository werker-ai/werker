import { expect } from 'vitest';
import {
	insert_factory_thread,
	list_factory_messages,
	list_factory_thread_participants,
	list_factory_threads,
	list_factory_turns,
	update_factory_member,
	update_factory_settings,
} from '../factories/factories.ts';
import { list_decisions } from '../runs/reads.ts';
import {
	cancel_run,
	claim_next_run,
	finish_run,
	insert_run,
	pause_run,
} from '../runs/runs.ts';
import { pg_test, test_database } from '../testing.ts';
import {
	enqueue_factory_message,
	factory_run_allowed_tools,
	factory_turn_room,
	request_factory_ask,
} from './factory-rooms.ts';
import { read_listening_turn } from './listening.ts';
import {
	read_turn_request,
	user_addressed_prompt,
} from './turn-prompts.ts';

pg_test(
	'a room: members asked together, a side room, a failed member, and follow-ups',
	async () => {
		const { owner, db, drop } = await test_database();

		const one = async (sql: string, values: unknown[]) =>
			(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

		try {
			const workspace = await one(
				'INSERT INTO auth.organization (name, slug, "createdAt") VALUES (\'Test\', gen_random_uuid()::text, now()) RETURNING id',
				[],
			);

			const connection = await one(
				"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'test') RETURNING id",
				[workspace],
			);

			const factory = await one(
				"INSERT INTO factories (workspace_id, name) VALUES ($1, 'Team') RETURNING id",
				[workspace],
			);

			const agent = (name: string) =>
				one(
					'INSERT INTO agents (workspace_id, name, instructions) VALUES ($1, $2, $2) RETURNING id',
					[workspace, name],
				);

			const lead = await agent('Lead');
			const ada = await agent('Ada');
			const bo = await agent('Bo');

			const team = await one(
				"INSERT INTO factory_teams (workspace_id, factory_id, name, position) VALUES ($1, $2, 'Team', 0) RETURNING id",
				[workspace, factory],
			);

			await owner.query(
				`INSERT INTO factory_members (workspace_id, factory_id, agent_id, role, responsibilities, model_id, allowed_tools, team_id)
				 VALUES ($1,$2,$3,'lead','Lead','model','{}',NULL), ($1,$2,$4,'member','Ada','model','{shell}',$6), ($1,$2,$5,'member','Bo','model','{}',$6)`,
				[workspace, factory, lead, ada, bo, team],
			);

			const thread = (await insert_factory_thread(
				db,
				workspace,
				factory,
				'Plan',
			))!;

			const to = (agent_id: string) => ({
				agent_id,
				model_id: 'model',
				connection_id: connection,
			});

			const agent_of = async (run_id: string) =>
				(
					await owner.query<{ agent_id: string }>(
						'SELECT agent_id FROM factory_turns WHERE run_id = $1',
						[run_id],
					)
				).rows[0]?.agent_id;

			// Claims queued runs until the wanted member's turn comes up; a
			// turn claimed on the way is kept for when its member is wanted.
			const claimed = new Map<string, number>();
			const held: { run_id: string; agent_id: string }[] = [];

			const claim = async (agent_id: string) => {
				const kept = held.findIndex(
					(item) => item.agent_id === agent_id,
				);

				if (kept >= 0) return held.splice(kept, 1)[0]!.run_id;

				for (;;) {
					const next = await claim_next_run(db, '1 minute');

					if (!next)
						throw new Error('No queued turn for this member.');
					claimed.set(next.run_id, next.run_attempts);

					const owner_id = await agent_of(next.run_id);

					if (owner_id === agent_id) return next.run_id;

					if (owner_id)
						held.push({ run_id: next.run_id, agent_id: owner_id });
				}
			};

			const done = (run_id: string, result: string) =>
				finish_run(
					db,
					workspace,
					run_id,
					{ status: 'done', result, error: null },
					claimed.get(run_id) ?? 1,
				);

			const message = {
				content: 'What should we build?',
				idempotency_key: 'first',
				recipients: [to(lead)],
			};

			const sent = await enqueue_factory_message(
				db,
				workspace,
				factory,
				thread,
				message,
			);

			expect(sent.run_ids).toHaveLength(1);
			await expect(
				enqueue_factory_message(
					db,
					workspace,
					factory,
					thread,
					message,
				),
			).resolves.toEqual({ ...sent, created: false });
			await expect(
				enqueue_factory_message(db, workspace, factory, thread, {
					...message,
					recipients: [to(lead), to(ada)],
				}),
			).rejects.toThrow('Idempotency key');

			const lead_turn = await claim(lead);

			expect(lead_turn).toBe(sent.run_ids[0]);
			expect(
				(
					await factory_turn_room(db, workspace, lead_turn)
				)?.members.map((member) => member.name),
			).toEqual(['Ada', 'Bo']);
			expect(
				await factory_run_allowed_tools(db, workspace, lead_turn),
			).toEqual([]);

			// A member cannot be changed while its team is working.
			const members = await owner.query<{ id: string }>(
				'SELECT id FROM factory_members WHERE agent_id = $1',
				[ada],
			);

			const change = () =>
				update_factory_member(
					db,
					workspace,
					factory,
					members.rows[0]!.id,
					{
						responsibilities: 'Ada',
						model_id: 'model',
						allowed_tools: ['mcp_call_tool'],
					},
				);

			await expect(change()).rejects.toThrow('work in progress');
			await expect(
				insert_run(db, workspace, {
					connection_id: connection,
					model_id: 'model',
					instructions: 'Standalone',
					workflow: null,
					agent_id: ada,
				}),
			).rejects.toThrow('launched from their factory');

			const ask = {
				content: 'One idea each, please.',
				targets: [to(ada), to(bo)],
			};

			await expect(
				request_factory_ask(db, workspace, lead_turn, 1, {
					content: 'Hello me',
					targets: [to(lead)],
				}),
			).rejects.toThrow('other member');
			await request_factory_ask(db, workspace, lead_turn, 1, ask);
			// A replayed tool call is accepted; a different second ask is not.
			await request_factory_ask(db, workspace, lead_turn, 1, ask);
			await expect(
				request_factory_ask(db, workspace, lead_turn, 1, {
					...ask,
					content: 'Something else',
				}),
			).rejects.toThrow('already asked');

			// Nothing is sent until the asking turn finishes.
			expect(
				await list_factory_turns(db, workspace, factory, thread),
			).toHaveLength(1);
			await done(lead_turn, 'Asking the team.');
			expect(
				await list_factory_thread_participants(
					db,
					workspace,
					factory,
					thread,
				),
			).toHaveLength(3);

			// Ada takes her question to Bo in a room of their own.
			const ada_turn = await claim(ada);

			await request_factory_ask(db, workspace, ada_turn, 1, {
				content: 'Is the queue idea sound?',
				targets: [to(bo)],
				room_subject: 'Queue check',
			});
			await done(ada_turn, 'Checking with Bo first.');

			const rooms = await list_factory_threads(
				db,
				workspace,
				factory,
			);

			expect(rooms.map((room) => room.subject)).toEqual([
				'Plan',
				'Queue check',
			]);

			const side = rooms[1]!.id;

			// Bo answers the lead; the lead still waits for Ada.
			const bo_turns = (
				await owner.query<{ run_id: string; thread_id: string }>(
					'SELECT run_id, thread_id FROM factory_turns WHERE agent_id = $1',
					[bo],
				)
			).rows;

			expect(bo_turns).toHaveLength(2);

			const first = await claim(bo);
			const second = await claim(bo);
			const in_side = bo_turns.find((row) => row.thread_id === side)!;
			const in_main = first === in_side.run_id ? second : first;

			// Bo owes Ada a reply in the side room, and Ada owes the lead.
			// Neither confirmation needs a new turn, even across rooms.
			for (const recipient of [ada, lead]) {
				await expect(
					request_factory_ask(db, workspace, in_side.run_id, 1, {
						content: 'I agree. Please confirm.',
						targets: [to(recipient)],
					}),
				).rejects.toThrow('already waiting for your reply');
			}

			await done(in_main, 'Bo: cache the thumbnails.');

			const lead_runs = () =>
				owner.query<{ run_id: string }>(
					'SELECT run_id FROM factory_turns WHERE agent_id = $1',
					[lead],
				);

			expect((await lead_runs()).rows).toHaveLength(1);

			// Bo's turn in the side room fails: Ada is told, and continues.
			await finish_run(
				db,
				workspace,
				in_side.run_id,
				{ status: 'failed', result: null, error: 'boom' },
				1,
			);

			const ada_followup = await claim(ada);

			expect(ada_followup).not.toBe(ada_turn);

			const prompt = await owner.query<{ instructions: string }>(
				'SELECT instructions FROM runs WHERE id = $1',
				[ada_followup],
			);

			expect(prompt.rows[0]!.instructions).toContain(
				"this member's turn failed without a reply",
			);
			expect((await lead_runs()).rows).toHaveLength(1);
			await done(ada_followup, 'Ada: use a queue.');

			// Everyone the lead asked has now finished: it gets its follow-up.
			const lead_followup = await claim(lead);

			const lead_prompt = await owner.query<{ instructions: string }>(
				'SELECT instructions FROM runs WHERE id = $1',
				[lead_followup],
			);

			expect(lead_prompt.rows[0]!.instructions).toContain(
				'Bo: cache the thumbnails.',
			);
			expect(lead_prompt.rows[0]!.instructions).toContain(
				'Ada: use a queue.',
			);
			expect(lead_prompt.rows[0]!.instructions).toContain(
				'report the outcome to the user',
			);
			expect(lead_prompt.rows[0]!.instructions).toContain(
				'Checking with Bo first.',
			);
			await done(lead_followup, 'We will use a queue and a cache.');

			// The final answer must leave no turn to run, even in a side room.
			expect(held).toHaveLength(0);
			expect(await claim_next_run(db, '1 minute')).toBeNull();

			// What each turn was asked, as the scores judge is shown it.
			expect(
				await read_turn_request(db, workspace, lead_turn),
			).toEqual({
				message: { from: 'User', content: 'What should we build?' },
				directive: user_addressed_prompt,
				replies: [],
			});
			expect(
				await read_turn_request(db, workspace, lead_followup),
			).toEqual({
				// A follow-up answers what its first turn was asked.
				message: { from: 'User', content: 'What should we build?' },
				directive: expect.stringContaining(
					'report the outcome to the user',
				),
				// The replies its prompt was given, Ada's interim one too.
				replies: [
					{ from: 'Ada', reply: 'Checking with Bo first.' },
					{ from: 'Bo', reply: 'Bo: cache the thumbnails.' },
					{ from: 'Ada', reply: 'Ada: use a queue.' },
				],
			});
			expect(
				await read_turn_request(db, workspace, ada_followup),
			).toEqual({
				message: { from: 'Lead', content: 'One idea each, please.' },
				directive: expect.stringContaining(
					'reply to the member who asked you',
				),
				replies: [
					{
						from: 'Bo',
						reply: "(this member's turn failed without a reply)",
					},
				],
			});

			const messages = await list_factory_messages(
				db,
				workspace,
				factory,
				thread,
			);

			expect(
				messages.map((item) => [
					item.author_agent_id,
					item.recipients,
					item.content,
				]),
			).toEqual([
				[null, [lead], 'What should we build?'],
				[lead, [], 'Asking the team.'],
				[lead, [ada, bo], 'One idea each, please.'],
				[ada, [lead], 'Checking with Bo first.'],
				[bo, [lead], 'Bo: cache the thumbnails.'],
				[ada, [lead], 'Ada: use a queue.'],
				[lead, [], 'We will use a queue and a cache.'],
			]);
			expect(
				(
					await list_factory_messages(db, workspace, factory, side)
				).map((item) => [item.author_agent_id, item.recipients]),
			).toEqual([[ada, [bo]]]);

			const turns = await list_factory_turns(
				db,
				workspace,
				factory,
				thread,
			);

			expect(turns.map((turn) => turn.status)).toEqual([
				'done',
				'done',
				'done',
				'done',
				'done',
			]);
			await expect(change()).resolves.toBe(true);

			// An ask left by an attempt that lost its lease is not sent by the
			// attempt that replaces it.
			const again = await enqueue_factory_message(
				db,
				workspace,
				factory,
				thread,
				{
					content: 'And the database?',
					idempotency_key: 'second',
					recipients: [to(lead), to(ada)],
					// Bo is in the room but not addressed: it reads along. A
					// listener who is addressed, or not in the room, is ignored.
					listeners: [to(bo), to(ada)],
				},
			);

			expect(again.run_ids).toHaveLength(2);

			const reading = await claim(bo);

			expect(
				(
					await owner.query<{
						listening: boolean;
						parent_run_id: string | null;
					}>(
						'SELECT listening, parent_run_id FROM factory_turns WHERE run_id = $1',
						[reading],
					)
				).rows,
			).toEqual([{ listening: true, parent_run_id: null }]);
			// What the read-along check is given about it.
			expect(
				await read_listening_turn(db, workspace, reading),
			).toEqual({
				message: { from: 'User', content: 'And the database?' },
				member: {
					name: 'Bo',
					role: 'member',
					responsibilities: 'Bo',
				},
				addressed: [
					{ name: 'Ada', role: 'member', responsibilities: 'Ada' },
					{ name: 'Lead', role: 'lead', responsibilities: 'Lead' },
				],
			});
			expect(
				await read_listening_turn(db, workspace, lead_turn),
			).toBeNull();
			// Staying quiet posts nothing.
			await done(reading, 'quiet: nothing to add.');
			expect(
				(
					await owner.query(
						'SELECT 1 FROM factory_messages WHERE run_id = $1',
						[reading],
					)
				).rowCount,
			).toBe(0);

			const stale = await claim(lead);

			await request_factory_ask(db, workspace, stale, 1, ask);
			await owner.query(
				"UPDATE runs SET lease_until = now() - interval '1 second' WHERE id = $1",
				[stale],
			);
			await expect(
				request_factory_ask(db, workspace, stale, 1, ask),
			).rejects.toThrow('no longer active');
			expect(await claim(lead)).toBe(stale);
			expect(claimed.get(stale)).toBe(2);
			await done(stale, 'Postgres.');
			expect(
				(
					await owner.query(
						'SELECT 1 FROM factory_turns WHERE parent_run_id = $1',
						[stale],
					)
				).rowCount,
			).toBe(0);

			// A member waiting on the user shows in Decisions with its room;
			// stopping it lets the member who asked carry on.
			const waiting = await claim(ada);

			// Only the edited member has the new grant on the next room turn.
			expect(
				await factory_run_allowed_tools(db, workspace, waiting),
			).toEqual(['mcp_call_tool']);
			expect(
				await factory_run_allowed_tools(db, workspace, stale),
			).toEqual([]);

			await request_factory_ask(db, workspace, waiting, 1, {
				content: 'Which engine?',
				targets: [to(bo)],
				listeners: [to(lead), to(bo)],
			});
			await done(waiting, 'Asking Bo.');

			// The lead reads Ada's question and speaks up. Nobody waits for it.
			const overheard = await claim(lead);

			await done(overheard, 'Lead: we already run Postgres.');
			expect(
				(
					await owner.query<{ recipients: string[] }>(
						'SELECT recipients FROM factory_messages WHERE run_id = $1',
						[overheard],
					)
				).rows,
			).toEqual([{ recipients: [] }]);

			const asked = await claim(bo);

			await pause_run(
				db,
				workspace,
				asked,
				{ index: 0, needs: 'Which cloud?', outputs: [] },
				1,
			);

			const decision = (await list_decisions(db, workspace)).find(
				(item) => item.id === asked,
			);

			expect(decision).toMatchObject({
				factory_id: factory,
				thread_id: thread,
				request: 'Which engine?',
				needs: 'Which cloud?',
			});
			expect(await cancel_run(db, workspace, asked)).toBe(true);

			const resumed = await claim(ada);

			expect(resumed).not.toBe(waiting);
			await done(resumed, 'Bo was stopped; use Postgres.');

			// Members cannot keep asking each other past the factory's limit.
			const limit = 8;

			expect(
				await update_factory_settings(db, workspace, factory, {
					conversation_prompt: null,
					turn_limit: limit,
					listen: true,
				}),
			).toBe(true);

			const wave = await enqueue_factory_message(
				db,
				workspace,
				factory,
				thread,
				{
					content: 'Loop?',
					idempotency_key: 'third',
					recipients: [to(lead)],
				},
			);

			const looping = await claim(lead);

			await owner.query(
				`WITH filler AS (
				   INSERT INTO runs (workspace_id, connection_id, model_id, instructions, agent_id, status)
				   SELECT $1, $2, 'model', 'Filler', $3, 'done' FROM generate_series(1, $6::int) RETURNING id
				 )
				 INSERT INTO factory_turns (run_id, workspace_id, factory_id, thread_id, agent_id, message_id, wave_id)
				 SELECT id, $1, $4, $5, $3, $7, $7 FROM filler`,
				[
					workspace,
					connection,
					bo,
					factory,
					thread,
					limit - 3,
					wave.message_id,
				],
			);
			await expect(
				request_factory_ask(db, workspace, looping, 1, ask),
			).rejects.toThrow(`has used its ${limit} turns`);
			// A member reading along counts towards the limit too.
			await expect(
				request_factory_ask(db, workspace, looping, 1, {
					content: 'Last one.',
					targets: [to(ada)],
					listeners: [to(bo)],
				}),
			).rejects.toThrow('has used its');
			await request_factory_ask(db, workspace, looping, 1, {
				content: 'Last one.',
				targets: [to(ada)],
			});
		} finally {
			await drop();
		}
	},
	30_000,
);
