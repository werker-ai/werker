import { goto } from '../../kit/navigation.ts';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	creating_run,
	creation_line,
	csv_text,
	done_outcome,
	events_path,
	generated_event,
	output_event,
	request,
	run_id,
	running_outcome,
	saved_agents,
	saved_run,
	saved_workflow,
	snapshot,
	step_event,
	step_results,
	steps,
} from './data.ts';

const send = <Data>(director: Director, kind: string, data: Data) =>
	director.emit(events_path, kind, data);

/** Creation's own lines, streamed on /new/<id>. */
async function stream_creation(director: Director) {
	send(director, 'run-status', running_outcome);
	send(director, 'run-event', {
		id: 900,
		at: '2026-11-30T09:00:01Z',
		kind: 'generating',
		text: 'Planning',
		data: { type: 'generating' },
	});

	const lines = [
		creation_line('l1', 'thinking', '', false),
		creation_line(
			'l2',
			'saying',
			'Splitting this into four steps, one agent each.',
			true,
		),
		creation_line(
			'l3',
			'lookup',
			'how competitors list their prices',
			true,
		),
		creation_line(
			'l4',
			'saying',
			'Writing each agent’s instructions.',
			true,
		),
	];

	for (const line of lines) {
		send(director, 'run-event', line);
		await director.wait(300);
	}

	send(director, 'run-event', generated_event());
}

/** One step goes waiting, running, done; the canvas follows. */
async function play_step(director: Director, index: number) {
	send(director, 'run-event', step_event(index, 'started'));
	await director.wait(850);
	send(director, 'run-event', output_event(index));
	send(director, 'run-event', step_event(index, 'done'));
	await director.wait(250);
}

const ordered_runs = () => ({
	workspace_name: 'Northwind Studio',
	runs: [],
});

export const scene: Scene = {
	start: '/new',
	sidebar: true,
	handlers: {
		watch_runs: ordered_runs,
		queue_run: async () => {
			await goto(`/new/${run_id}`);
		},
		get_run_workflow: () => snapshot,
		get_run_steps: () => step_results,
		get_run_usage: () => [],
		get_run_interventions: () => ({
			answers: 0,
			stops: 0,
			reruns: 0,
		}),
		get_run_scores: () => [],
		get_run_batch: () => [],
		get_workflow: () => saved_workflow,
		get_agents: () => saved_agents,
	},
	data: (pathname) => {
		if (pathname.startsWith('/new/')) return { run: creating_run };

		if (pathname.startsWith('/runs/'))
			return { run: saved_run, can_view_audit: false };

		return {};
	},
	script: async (director) => {
		const real_fetch = window.fetch.bind(window);
		window.fetch = (input, init) =>
			new Request(input, init).url.includes('/files/')
				? Promise.resolve(new Response(csv_text))
				: real_fetch(input, init);

		await director.click('textarea', 300);
		void director.zoom('textarea', 1.4, 500);
		await director.type(request, 8);
		await director.wide();
		await director.click('button[type=submit]');

		await director.find('[data-motion-title]');
		await director.wait(400);
		await stream_creation(director);

		// The page opens the run by itself once the work is saved.
		await director.find('[role=figure]');
		await director.wide(500);
		// The title and all four steps fit the frame together.
		const last = await director.find('text=Write the report');
		last
			.closest('.svelte-flow__node')
			?.scrollIntoView({ block: 'end' });
		await director.wait(600);

		for (let index = 0; index < steps.length; index++)
			await play_step(director, index);

		send(director, 'run-status', done_outcome);
		await director.wide();
		await director.wait(500);
		await director.scroll_to('text=Result');
		const heading = await director.find('text=Result');
		const card = heading.closest('[data-slot=card]') ?? heading;
		await director.zoom_to(card, 1.15, 700);
		await director.wait(1600);
		await director.wide(600);
		// On to the file the run kept.
		await director.scroll_to('text=Files', 900);
		await director.wait(2000);
	},
};
