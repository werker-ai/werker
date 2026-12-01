import {
	create_factory,
	create_factory_thread,
	fit_factory_team,
	get_factory,
	get_factory_thread,
	list_workspace_models,
	read_change,
	send_factory_message,
} from '@werkerai/core';
import type { SandboxImage } from '@werkerai/domain';
import { status_in, working_run_statuses } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { factory_image_case } from './cases.ts';
import { images_with } from './checks.ts';
import {
	started_from,
	stop_unfinished,
	wait_for_runs,
	type Place,
} from './runs.ts';

export type FactoryImageOutcome = {
	name: string;
	pass: boolean;
	skipped?: string;
	factory_id?: string;
	/** The member with the shell whose image was checked, and that image. */
	analyst?: { name: string; sandbox_image: string | null };
	/** The image the analyst's turn started its sandbox from. */
	started_from?: string | null;
	reply?: string;
	problems: string[];
};

const sleep = (ms: number) =>
	new Promise((done) => setTimeout(done, ms));

/**
 * Creates the factory with the starting team, fits it to the brief as
 * /new does (a change by asking, applied when proposed), and waits for
 * the fitted team.
 */
async function set_up_factory(
	{ db, workspace_id }: Place,
	model_id: string,
	deadline: number,
) {
	const factory_id = await create_factory(db, workspace_id, {
		name: `Eval ${factory_image_case.name} ${randomUUID().slice(0, 8)}`,
		description: factory_image_case.brief,
		// The starting team, as /new makes it; the specialist may be
		// given the shell.
		members: [
			{
				agent_id: 'preset:lead',
				role: 'lead',
				model_id,
				allowed_tools: [],
				responsibilities: 'Leads the team.',
			},
			{
				agent_id: 'preset:member',
				role: 'member',
				model_id,
				allowed_tools: ['shell'],
				responsibilities: 'Does the work.',
			},
		],
	});

	const queued = await fit_factory_team(
		db,
		workspace_id,
		factory_id,
		() => list_workspace_models(db, workspace_id),
	);

	if (!queued?.run_id)
		return { factory_id, error: 'the fit could not be queued' };

	while (Date.now() < deadline) {
		const { change } = await read_change(db, workspace_id, {
			kind: 'factory',
			id: factory_id,
		});

		if (change?.status === 'applied')
			return { factory_id, error: null };

		if (change && change.status !== 'working')
			return {
				factory_id,
				error: change.error ?? `the fit ended ${change.status}`,
			};
		await sleep(3000);
	}

	return { factory_id, error: 'the team was not fitted in time' };
}

/**
 * Sends the request to the lead and waits until the lead has given a
 * result line, or the room has stayed quiet. Returns the turns taken
 * and the lead's last message.
 */
async function ask_the_team(
	place: Place,
	factory_id: string,
	lead_id: string,
	deadline: number,
) {
	const { db, workspace_id } = place;

	const thread_id = await create_factory_thread(
		db,
		workspace_id,
		factory_id,
		{ subject: factory_image_case.name },
	);

	if (!thread_id) throw new Error('Could not open a room.');

	await send_factory_message(
		db,
		workspace_id,
		factory_id,
		thread_id,
		{
			content: factory_image_case.request,
			recipient_agent_ids: [lead_id],
			idempotency_key: `eval:images:${randomUUID()}`,
		},
	);

	const read = () =>
		get_factory_thread(db, workspace_id, factory_id, thread_id);

	// A follow-up turn is queued after a reply, so the room is only
	// taken as quiet when nothing was running three reads in a row.
	let quiet = 0;

	while (Date.now() < deadline && quiet < 3) {
		await sleep(4000);
		const room = await read();
		const turns = room?.turns ?? [];

		const said = room?.messages.some(
			(message) =>
				message.author_agent_id === lead_id &&
				message.content.includes('RESULT='),
		);

		if (said) break;

		const running = turns.filter((turn) =>
			status_in(working_run_statuses, turn.status),
		);

		await wait_for_runs(
			place,
			running.map((turn) => turn.run_id),
			deadline,
		);
		quiet = running.length ? 0 : quiet + 1;
	}

	const room = await read();

	for (const turn of room?.turns ?? [])
		await stop_unfinished(place, turn.run_id);

	return {
		turns: room?.turns ?? [],
		reply:
			room?.messages.findLast(
				(message) => message.author_agent_id === lead_id,
			)?.content ?? '',
	};
}

/** The team's lead and its member with the shell, once the team is written. */
async function team_of(
	{ db, workspace_id }: Place,
	factory_id: string,
) {
	const factory = await get_factory(db, workspace_id, factory_id);

	return {
		lead: factory?.members.find((member) => member.role === 'lead'),
		analyst: factory?.members.find(
			(member) =>
				member.role === 'member' &&
				member.allowed_tools.includes('shell'),
		),
	};
}

/**
 * A team fitted to a brief: the member given the shell must get a
 * listed image found to have what the brief names, its turn's sandbox
 * must start from that image, and the lead must report the number the
 * analyst worked out there.
 */
export async function run_factory_image_case(
	place: Place,
	model_id: string,
	images: readonly SandboxImage[],
	timeout_ms: number,
): Promise<FactoryImageOutcome> {
	const outcome: FactoryImageOutcome = {
		name: factory_image_case.name,
		pass: false,
		problems: [],
	};

	const fitting = images_with(images, factory_image_case.uses);

	if (!fitting.length) {
		outcome.skipped = `no listed image has ${factory_image_case.uses}`;

		return outcome;
	}

	const deadline = Date.now() + timeout_ms;

	const { factory_id, error } = await set_up_factory(
		place,
		model_id,
		deadline,
	);

	outcome.factory_id = factory_id;

	if (error) {
		outcome.problems.push(`team fit: ${error}`);

		return outcome;
	}

	const { lead, analyst } = await team_of(place, factory_id);

	if (!lead || !analyst) {
		outcome.problems.push('the team has no member with the shell');

		return outcome;
	}

	const image = analyst.sandbox_image ?? null;

	outcome.analyst = { name: analyst.name, sandbox_image: image };

	if (!fitting.some((item) => item.image === image))
		outcome.problems.push(
			`${analyst.name} was given ${image ?? 'the default image'}, which was not found to have ${factory_image_case.uses}`,
		);

	const asked = await ask_the_team(
		place,
		factory_id,
		lead.agent_id,
		deadline,
	);

	outcome.reply = asked.reply;

	// The analyst's turns that used a sandbox started it from its image.
	const used = await Promise.all(
		asked.turns
			.filter((turn) => turn.agent_id === analyst.agent_id)
			.map((turn) => started_from(place, turn.run_id)),
	);

	outcome.started_from = used.find((item) => item !== null) ?? null;

	if (outcome.started_from !== image)
		outcome.problems.push(
			`the analyst's sandbox started from ${outcome.started_from ?? 'nothing'}, not ${image ?? 'its image'}`,
		);

	// The number may be written with separators or emphasis.
	if (
		!asked.reply
			.replace(/[,*`\s]/g, '')
			.includes(factory_image_case.expected)
	)
		outcome.problems.push(
			`the lead did not report ${factory_image_case.expected}`,
		);

	outcome.pass = outcome.problems.length === 0;

	return outcome;
}
