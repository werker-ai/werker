import { forget } from '../../kit/events.ts';
import { goto } from '../../kit/navigation.ts';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	brief,
	factory_id,
	factory_with,
	idle,
	no_change,
	no_work,
	question,
	request,
	run,
	run_event,
	run_id,
	run_path,
	status,
} from './data.ts';

const state = $state({ members: 1 });

const say = (director: Director, line: string, text: string) =>
	director.emit(
		run_path,
		'run-event',
		run_event({
			type: 'creation',
			line,
			kind: 'saying',
			text,
			done: true,
		}),
	);

const looked = (director: Director) =>
	director.emit(
		run_path,
		'run-event',
		run_event({
			type: 'creation',
			line: '0.1',
			kind: 'looking',
			text: '',
			done: true,
			looked: [{ connection: null }, { connection: 'Code host' }],
		}),
	);

/** Creation reads the request and works out what to ask. */
async function read_request(director: Director) {
	director.emit(run_path, 'run-status', status({}));
	director.emit(
		run_path,
		'run-event',
		run_event({ type: 'generating' }),
	);
	await director.wait(500);
	say(director, '0.0', 'This is ongoing work, so a team fits it.');
	await director.wait(600);
	looked(director);
	await director.wait(700);
}

async function ask(director: Director) {
	director.emit(
		run_path,
		'run-status',
		status({
			status: 'needs_input',
			needs: 'Hosting: Where should the bookings site run?',
			questions: [question],
			resumes: 1,
			shaping: { kind: 'factory', rounds: 1 },
		}),
	);
	await director.wait(500);
	await director.zoom('form[id^=shaping]', 1.3);
	await director.click('text=A cloud host');
	await director.wide();
	await director.click('text=Continue');
	await director.wait(300);
}

async function show_brief(director: Director) {
	say(director, '0.0', 'Planning a lead and four specialists.');
	await director.wait(700);
	director.emit(
		run_path,
		'run-status',
		status({
			status: 'needs_input',
			needs: 'Approve the brief.',
			resumes: 2,
			shaping: {
				kind: 'factory',
				rounds: 1,
				answered: {
					questions: [question],
					answers: ['A cloud host'],
				},
				brief,
			},
		}),
	);
	await director.wait(500);
	await director.zoom('form[id^=shaping]', 1.2);
	await director.wait(900);
	await director.click('text=Approve and start');
	await director.wide();
	await director.wait(300);
}

async function save(director: Director) {
	say(director, '0.0', 'Writing the team.');
	await director.wait(600);
	director.emit(
		run_path,
		'run-event',
		run_event({ type: 'factory', factory_id, name: 'Bookings site' }),
	);
	director.emit(run_path, 'run-status', status({ status: 'done' }));
	// The page opens the factory after a moment.
	await director.wait(1900);
}

async function team_appears(director: Director) {
	const events = `/factories/${factory_id}/activity`;

	director.emit(events, 'change', no_change);
	director.emit(events, 'threads', []);
	director.emit(events, 'status', idle);
	await director.wait(700);
	// On the team from the start, so each member is seen to join.
	void director.zoom('[aria-label="Team now"]', 1.15);

	for (const members of [2, 3, 4, 5]) {
		state.members = members;
		await director.wait(450);

		// The list grows past the bottom of a phone's frame.
		if (director.phone)
			await director.zoom('[aria-label="Team now"]', 1.15, 0);
	}

	await director.wait(900);
	await director.wide(900);
	await director.wait(1200);
}

export const scene: Scene = {
	// The request is already typed: the hero shows the typing.
	start: `/new?q=${encodeURIComponent(request)}`,
	handlers: {
		queue_run: async () => {
			await goto(`/new/${run_id}`);
		},
		answer_creation: () => forget(run_path),
		approve_brief: () => forget(run_path),
		get_factory: () => factory_with(state.members),
		get_room_metrics: () => [],
		get_work_breakdown: () => [],
		get_work_metrics: () => no_work,
	},
	data: (pathname) => (pathname === `/new/${run_id}` ? { run } : {}),
	script: async (director) => {
		await director.wait(500);
		await director.click('button[type=submit]');
		await director.wait(500);
		await read_request(director);
		await ask(director);
		await director.wait(300);
		await show_brief(director);
		await save(director);
		await team_appears(director);
	},
};
