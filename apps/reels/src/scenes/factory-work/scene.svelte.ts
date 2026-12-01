import type {
	FactoryMessage,
	FactoryThread,
	FactoryTurn,
	Project,
	ProjectFile,
	ProjectSave,
} from '@werkerai/domain';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	active,
	cancel_page,
	factory,
	factory_id,
	files,
	idle_status,
	message,
	no_summary,
	project,
	save,
	subject,
	thread,
	thread_id,
	turn,
} from './data.ts';

type Room = {
	messages: FactoryMessage[];
	turns: FactoryTurn[];
	participants: string[];
	has_project: boolean;
	cost: number;
};

const room = $state<Room>({
	messages: [],
	turns: [],
	participants: ['maya'],
	has_project: false,
	cost: 0,
});

const thread_path = `/factories/${factory_id}/threads/${thread_id}/activity`;
const factory_path = `/factories/${factory_id}/activity`;

const detail = () => ({
	thread: { ...thread } satisfies FactoryThread,
	cost: { cost: Math.round(room.cost * 100) / 100, complete: true },
	participants: [...room.participants],
	opened_from: null,
	messages: $state.snapshot(room.messages),
	turns: $state.snapshot(room.turns),
});

const status = () =>
	idle_status(
		room.turns
			.filter(
				(t) => t.status === 'running' || t.status === 'needs_input',
			)
			.map((t) => active(t, subject, null)),
		room.has_project,
	);

/** Sends what the room now holds to the open pages. */
const publish = (director: Director) => {
	director.emit(thread_path, 'thread', detail());
	director.emit(thread_path, 'status', status());
	director.emit(factory_path, 'status', status());
};

const set_status = (run_id: string, next: FactoryTurn['status']) => {
	const found = room.turns.find((t) => t.run_id === run_id);

	if (!found) return;
	found.status = next;
	found.started_at =
		next === 'running' ? new Date().toISOString() : found.started_at;
	found.needs = next === 'needs_input' ? found.needs : null;
};

const say = (
	id: string,
	from: string,
	to: string[],
	content: string,
	run_id: string,
) => room.messages.push(message(id, from, to, content, run_id));

const add_turn = (t: FactoryTurn) => {
	room.turns.push(t);

	if (!room.participants.includes(t.agent_id))
		room.participants.push(t.agent_id);
};

const project_detail = () => ({
	project: project satisfies Project,
	versions: 3,
	latest: save satisfies ProjectSave,
	changed: files
		.slice(0, 5)
		.map((file) => ({ path: file.path, change: 'added' as const })),
});

export const scene: Scene = {
	start: `/factories/${factory_id}`,
	handlers: {
		get_factory: () => factory,
		get_factories: () => ({ factories: [factory], can_create: true }),
		get_factory_thread: () => detail(),
		create_factory_thread: () => thread_id,
		send_factory_message: () => {
			room.messages.push(
				message('m1', null, ['maya'], subject, null),
			);
			add_turn(turn('maya-1', 'maya', 'm1', 'running'));
		},
		get_factory_project: () =>
			room.has_project ? project_detail() : null,
		get_projects: () => [project],
		get_project: () => ({
			project,
			saves: [save],
			version: project.head,
			files: files satisfies ProjectFile[],
		}),
		get_project_file: () => ({ text: cancel_page }),
		watch_project_preview: () => ({
			support: { available: true },
			preview: null,
		}),
		get_room_metrics: () => [],
		get_work_metrics: () => no_summary,
		get_work_breakdown: () => [],
		answer_run: () => {
			set_status('server-1', 'running');
		},
	},
	script: async (director) => {
		await start_request(director);
		await hand_out(director);
		await answer_question(director);
		await finish_work(director);
		await show_project(director);
	},
};

async function start_request(d: Director) {
	d.emit(factory_path, 'change', { change: null, events: [] });
	d.emit(factory_path, 'threads', []);
	d.emit(factory_path, 'status', status());
	await d.wait(200);
	await d.click('textarea');
	await d.zoom('textarea', 1.4, 600);
	await d.type(subject, 24);
	await d.click('form button[type="submit"]');
	await d.find('h1');
	publish(d);
	await d.wide(500);
	await d.wait(900);
}

async function hand_out(d: Director) {
	set_status('maya-1', 'done');
	say(
		'm2',
		'maya',
		['build', 'server', 'write'],
		'Build: the cancellation page. Server: the cancel endpoint. Write: the guest email.',
		'maya-1',
	);

	for (const [run, who] of [
		['build-1', 'build'],
		['server-1', 'server'],
		['write-1', 'write'],
	] as const)
		add_turn(
			turn(run, who, 'm2', 'running', { parent_run_id: 'maya-1' }),
		);
	publish(d);
	run_cost(d);
	await d.wait(900);
	const row = await d.find('text=View run');
	await d.zoom_to(
		row.parentElement?.parentElement?.parentElement ?? row,
		1.45,
		800,
	);
	await d.wait(1600);
	await d.wide(600);
}

/** The conversation's cost rises while members work, up to $0.42. */
function run_cost(d: Director) {
	const tick = () => {
		if (room.cost >= 0.42) return;
		room.cost = Math.min(0.42, room.cost + 0.012);
		d.emit(thread_path, 'thread', detail());
		setTimeout(tick, 400);
	};

	room.cost = 0.03;
	setTimeout(tick, 400);
}

async function answer_question(d: Director) {
	const asking = room.turns.find((t) => t.run_id === 'server-1');

	if (asking)
		asking.needs =
			'Can guests cancel with only their booking code, or must they sign in first?';
	set_status('server-1', 'needs_input');
	publish(d);
	await d.wait(500);
	await d.zoom('article textarea', 1.5, 700);
	await d.click('article textarea');
	await d.type('Booking code is enough. Keep it simple.', 26);
	await d.click('text=Continue the run');
	set_status('server-1', 'running');
	publish(d);
	await d.wide(600);
	await d.wait(800);
}

async function finish_work(d: Director) {
	set_status('build-1', 'done');
	say(
		'm3',
		'build',
		['maya'],
		'The cancel page is up at /cancel.',
		'build-1',
	);
	publish(d);
	await d.wait(1000);
	set_status('write-1', 'done');
	say(
		'm4',
		'write',
		['maya'],
		'Cancellation email is written.',
		'write-1',
	);
	set_status('server-1', 'done');
	say(
		'm5',
		'server',
		['maya'],
		'POST /api/cancel works for a booking code.',
		'server-1',
	);
	publish(d);
	await d.wait(1000);
	add_turn(
		turn('maya-2', 'maya', 'm5', 'done', {
			continues_run_id: 'maya-1',
		}),
	);
	say(
		'm6',
		'maya',
		['check'],
		'Check: test the whole cancel flow.',
		'maya-2',
	);
	add_turn(
		turn('check-1', 'check', 'm6', 'running', {
			parent_run_id: 'maya-2',
		}),
	);
	publish(d);
	await d.wait(2200);
	set_status('check-1', 'done');
	say('m7', 'check', ['maya'], 'All 9 checks pass.', 'check-1');
	add_turn(
		turn('maya-3', 'maya', 'm7', 'done', {
			continues_run_id: 'maya-2',
		}),
	);
	say(
		'm8',
		'maya',
		[],
		'Done. Guests can cancel at /cancel with their booking code, and all 9 checks pass. The files are saved in the project.',
		'maya-3',
	);
	room.has_project = true;
	publish(d);
	await d.wait(600);
}

async function show_project(d: Director) {
	if (d.phone) await d.click('text=Team and project');
	await d.zoom('section[aria-label="Project"]', 1.6, 800);
	await d.wait(1200);
	await d.wide(500);
	await d.click('text=Browse');
	await d.wait(900);
	await d.click('text=+page.svelte');

	if (d.phone) {
		// Its text opens under the list of files.
		await d.wait(300);
		const path = await d.find('text=src/routes/cancel/+page.svelte');
		path.scrollIntoView({ block: 'start' });
	}

	await d.wait(1500);
}
