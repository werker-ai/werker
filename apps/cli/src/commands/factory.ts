import type { Factory, FactoryThread } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { randomUUID } from 'node:crypto';
import { connect } from '../client.ts';
import { CliError, usage } from '../failure.ts';
import { given_text, ids } from '../input.ts';
import { guarded, one_line, print } from '../output.ts';
import { file_flag, json_flag } from './shared.ts';

type Room = {
	thread: FactoryThread;
	messages: { agent_name?: string | null; content: string }[];
	turns: { status: string }[];
};

const factory_arg = {
	factory: {
		type: 'positional',
		description: 'The factory’s ID',
		required: true,
	},
} as const;

const thread_arg = {
	thread: {
		type: 'positional',
		description: 'The room’s ID',
		required: true,
	},
} as const;

const list = defineCommand({
	meta: { name: 'list', description: 'List factories' },
	args: json_flag,
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<Factory[]>('factories.list'),
				args.json,
				(all) =>
					all.map(
						({ id, name, description }) =>
							`${id}  ${name}  ${one_line(description, 60)}`,
					),
			);
		}),
});

const show = defineCommand({
	meta: {
		name: 'show',
		description: 'A factory’s members and rooms',
	},
	args: { ...factory_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();
			const input = { factory_id: args.factory };

			const [factory, threads] = await Promise.all([
				client.call<Factory>('factories.get', input),
				client.call<FactoryThread[]>('factories.threads', input),
			]);

			print({ factory, threads }, args.json, () => [
				factory.name,
				...factory.members.map(
					(member) =>
						`  ${member.agent_id}  ${member.name} (${member.role})`,
				),
				'Rooms',
				...threads.map(
					(thread) =>
						`  ${thread.id}  ${thread.status}  ${thread.subject}`,
				),
			]);
		}),
});

const read = defineCommand({
	meta: { name: 'read', description: 'Read a room' },
	args: { ...factory_arg, ...thread_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<Room>('factories.thread', {
					factory_id: args.factory,
					thread_id: args.thread,
				}),
				args.json,
				(room) => [
					room.thread.subject,
					...room.messages.flatMap((message) => [
						'',
						`${message.agent_name ?? 'You'}:`,
						message.content,
					]),
					'',
					`${room.turns.filter((turn) => turn.status === 'queued' || turn.status === 'running').length} turns in progress`,
				],
			);
		}),
});

/** Who a message goes to: who was asked for, else the factory's lead. */
export function recipients(
	members: readonly Pick<
		Factory['members'][number],
		'agent_id' | 'role'
	>[],
	to: string | undefined,
) {
	const asked = ids(to);

	if (asked.length) return asked;

	const lead = members.find(({ role }) => role === 'lead');

	if (!lead)
		throw new CliError('The factory has no lead. Say who with --to.');

	return [lead.agent_id];
}

const send = defineCommand({
	meta: {
		name: 'send',
		description:
			'Send a message to a room, or open one with --subject. Prints the room’s ID and returns.',
	},
	args: {
		...factory_arg,
		thread: { type: 'string', description: 'The room’s ID' },
		subject: {
			type: 'string',
			description: 'Open a new room with this subject',
		},
		to: {
			type: 'string',
			description:
				'Agent IDs to address, with commas; the lead unless given',
		},
		key: {
			type: 'string',
			description:
				'The same key on a retry sends the message only once',
		},
		...file_flag,
		...json_flag,
	},
	run: ({ args }) =>
		guarded(async () => {
			if (!args.thread === !args.subject)
				throw usage('Give --thread or --subject.');

			const content = await given_text(
				args._.slice(1),
				args.file,
				'a message',
			);

			const client = connect();
			const factory_id = args.factory;

			const factory = await client.call<Factory>('factories.get', {
				factory_id,
			});

			const recipient_agent_ids = recipients(
				factory.members,
				args.to,
			);

			const thread_id =
				args.thread ??
				(
					await client.call<FactoryThread>('factories.open_thread', {
						factory_id,
						subject: args.subject,
					})
				).id;

			const sent = await client.call<{ run_ids: string[] }>(
				'factories.send',
				{
					factory_id,
					thread_id,
					recipient_agent_ids,
					content,
					idempotency_key: args.key ?? randomUUID(),
				},
			);

			print({ thread_id, ...sent }, args.json, () => [thread_id]);
		}),
});

const stop = defineCommand({
	meta: { name: 'stop', description: 'Stop the work in a room' },
	args: { ...factory_arg, ...thread_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<{ here: number; elsewhere: number }>(
					'factories.stop',
					{ factory_id: args.factory, thread_id: args.thread },
				),
				args.json,
				({ here, elsewhere }) => [
					`Stopped ${here} turns here and ${elsewhere} in other rooms.`,
				],
			);
		}),
});

export const factory = defineCommand({
	meta: { name: 'factory', description: 'Work with factories' },
	subCommands: { list, show, read, send, stop },
});
