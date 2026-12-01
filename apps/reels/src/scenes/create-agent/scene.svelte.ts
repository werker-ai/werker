import { forget } from '../../kit/events.ts';
import { goto } from '../../kit/navigation.ts';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	brief,
	creating_run,
	event,
	events_path,
	line,
	plain_event,
	question,
	request,
	result,
	run_id,
	saved_run,
	status,
} from './data.ts';

const send = (
	director: Director,
	...events: Parameters<typeof event>[0][]
) => {
	for (const data of events)
		director.emit(events_path, 'run-event', event(data));
};

const lines = async (director: Director) => {
	director.emit(
		events_path,
		'run-status',
		status({ status: 'running', resumes: 0 }),
	);
	send(director, { type: 'generating' });
	await director.wait(300);
	director.emit(
		events_path,
		'run-event',
		line(
			'0.0.0',
			'saying',
			'Reading your request: a feedback CSV in, a one-page summary out.',
		),
	);
	await director.wait(700);
	director.emit(
		events_path,
		'run-event',
		line('0.0.1', 'looking', '', true),
	);
	await director.wait(500);
	director.emit(
		events_path,
		'run-event',
		line(
			'0.0.2',
			'saying',
			'This is one job, so one agent is enough.',
		),
	);
	await director.wait(700);
};

const ask = async (director: Director) => {
	director.emit(
		events_path,
		'run-event',
		line('0.0.3', 'asked', 'Who will read the summary?'),
	);
	director.emit(
		events_path,
		'run-status',
		status({
			status: 'needs_input',
			resumes: 1,
			needs: 'Audience: Who will read the summary?',
			questions: [question],
			shaping: { kind: 'agent', rounds: 1 },
		}),
	);
	await director.zoom('text=Who will read the summary?', 1.3);
	await director.click('text=The product team');
	await director.wide();
	await director.click('text=Continue');
};

const draft_brief = async (director: Director) => {
	send(director, { type: 'generating' });
	await director.wait(700);
	director.emit(
		events_path,
		'run-event',
		line('1.0.0', 'saying', 'Writing a plan for the product team.'),
	);
	await director.wait(1000);
	director.emit(
		events_path,
		'run-event',
		line('1.0.1', 'brief', 'A brief to approve.'),
	);
	director.emit(
		events_path,
		'run-status',
		status({
			status: 'needs_input',
			resumes: 2,
			needs: 'Approve the brief.',
			shaping: { kind: 'agent', rounds: 1, brief },
		}),
	);
	await director.zoom('text=Approve and start', 1.4, 900);
	await director.click('text=Approve and start');
	await director.wide();
};

const save = async (director: Director) => {
	director.emit(
		events_path,
		'run-status',
		status({ status: 'running', resumes: 3 }),
	);
	send(director, { type: 'generating' });
	await director.wait(700);
	director.emit(
		events_path,
		'run-event',
		line('2.0.0', 'saying', 'Saving the agent.'),
	);
	await director.wait(800);
	send(director, {
		type: 'generated',
		steps: [
			{ name: 'Summarise feedback', instructions: brief.summary },
		],
	});
	await director.wait(1800);
};

const activity = async (director: Director) => {
	const say = (kind: string, text: string) =>
		director.emit(events_path, 'run-event', plain_event(kind, text));

	// On a phone it is below the run's title and buttons.
	if (director.phone) await director.scroll_to('text=Activity');
	say('pi.user', request);
	await director.wait(700);
	say('pi.assistant', 'I will read the CSV first.');
	await director.wait(700);
	say(
		'pi.assistant',
		'tool bash({"command":"head -n 5 /work/feedback.csv"})',
	);
	await director.wait(700);
	say(
		'pi.tool-result',
		'id,date,comment\n1,2026-10-02,"exports take forever"\n2,2026-10-02,"love the support team!!"\n2,2026-10-02,"love the support team!!"',
	);
	await director.wait(800);
	say(
		'pi.assistant',
		'Cleaned 212 comments and grouped them into 5 themes.',
	);
	await director.wait(900);

	for (const change of ['started', 'done'] as const)
		send(director, {
			type: 'step',
			index: 0,
			name: 'Summarise feedback',
			change,
		});
	director.emit(
		events_path,
		'run-status',
		status({
			status: 'done',
			result,
			finished_at: '2026-11-30T09:01:20Z',
		}),
	);
	await director.wait(900);
};

export const scene: Scene = {
	// The request is already typed: the hero shows the typing.
	start: `/new?q=${encodeURIComponent(request)}`,
	handlers: {
		queue_run: () => goto(`/new/${run_id}`),
		answer_creation: () => forget(events_path),
		approve_brief: () => forget(events_path),
		get_run_workflow: () => null,
		get_run_steps: () => [],
		get_run_usage: () => [],
		get_run_interventions: () => ({
			answers: 1,
			stops: 0,
			reruns: 0,
		}),
		get_run_scores: () => [],
		get_run_batch: () => [],
	},
	data: (pathname) => {
		if (pathname.startsWith('/runs/')) return { run: saved_run };

		return pathname.startsWith('/new/') ? { run: creating_run } : {};
	},
	script: async (director) => {
		await director.wait(500);
		await director.click('button[type=submit]');
		await director.wide();
		await lines(director);
		await ask(director);
		await draft_brief(director);
		await save(director);
		await activity(director);
		const card = await director.find('text=Result');
		await director.zoom_to(
			card.closest('[data-slot=card]') ?? card,
			1.3,
			900,
		);
		await director.wait(1500);
	},
};
