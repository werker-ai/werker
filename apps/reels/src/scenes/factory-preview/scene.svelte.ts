import type {
	FactoryMessage,
	FactoryThread,
	FactoryTurn,
	Project,
	ProjectFile,
	ProjectPreview,
	ProjectPreviewView,
	ProjectSave,
} from '@werkerai/domain';
import { emit } from '../../kit/events.ts';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	cancel_page,
	factory,
	factory_id,
	files,
	idle_status,
	message,
	no_summary,
	project,
	project_id,
	save,
	subject,
	thread,
	thread_id,
	turn,
} from '../factory-work/data.ts';
import site_page from './site.html?url';

const site_address = 'https://cancel-bookings.preview.example';
const thread_path = `/factories/${factory_id}/threads/${thread_id}/activity`;
const factory_path = `/factories/${factory_id}/activity`;

const started = Date.now() - 140_000;

// Spread over a couple of minutes, so "Team worked for" reads right.
const spread = (list: FactoryMessage[]): FactoryMessage[] =>
	list.map((m, i) => ({
		...m,
		created_at: new Date(started + i * 24_000).toISOString(),
	}));

const messages: FactoryMessage[] = spread([
	message('m1', null, ['maya'], subject, null),
	message(
		'm2',
		'maya',
		['build', 'server', 'write'],
		'Build: the cancellation page. Server: the cancel endpoint. Write: the guest email.',
		'maya-1',
	),
	message(
		'm3',
		'build',
		['maya'],
		'The cancel page is up at /cancel.',
		'build-1',
	),
	message(
		'm5',
		'server',
		['maya'],
		'POST /api/cancel works for a booking code.',
		'server-1',
	),
	message('m7', 'check', ['maya'], 'All 9 checks pass.', 'check-1'),
	message(
		'm8',
		'maya',
		[],
		'Done. Guests can cancel at /cancel with their booking code, and all 9 checks pass. The files are saved in the project.',
		'maya-3',
	),
]);

const turns: FactoryTurn[] = [
	turn('maya-1', 'maya', 'm1', 'done'),
	turn('build-1', 'build', 'm2', 'done', { parent_run_id: 'maya-1' }),
	turn('server-1', 'server', 'm2', 'done', {
		parent_run_id: 'maya-1',
	}),
	turn('write-1', 'write', 'm2', 'done', { parent_run_id: 'maya-1' }),
	turn('check-1', 'check', 'm5', 'done', { parent_run_id: 'maya-1' }),
	turn('maya-3', 'maya', 'm7', 'done', {
		continues_run_id: 'maya-1',
	}),
];

/** What the preview is at; the script moves it along. */
const view = $state<{ preview: ProjectPreview | null }>({
	preview: null,
});

const make_preview = (
	status: ProjectPreview['status'],
): ProjectPreview => ({
	id: 'preview-1',
	project_id,
	commit_id: project.head ?? '',
	status,
	stopping: false,
	plan: {
		source: 'package_json',
		install: 'pnpm install',
		start: 'pnpm start',
		port: 3000,
		assumed: null,
	},
	url: status === 'running' ? site_address : null,
	error: null,
	output: null,
	created_at: new Date().toISOString(),
	expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
});

const preview_view = (): ProjectPreviewView => ({
	support: { available: true },
	preview: view.preview ? { ...view.preview } : null,
});

const detail = () => ({
	thread: { ...thread } satisfies FactoryThread,
	cost: { cost: 0.42, complete: true },
	participants: ['maya', 'build', 'server', 'check', 'write'],
	opened_from: null,
	messages,
	turns,
});

const project_detail = () => ({
	project: project satisfies Project,
	versions: 3,
	latest: save satisfies ProjectSave,
	changed: files
		.slice(0, 5)
		.map((file) => ({ path: file.path, change: 'added' as const })),
});

// Sent before the page opens, so it opens with the work finished.
emit(thread_path, 'thread', detail());

emit(thread_path, 'status', idle_status([], true));

emit(factory_path, 'change', { change: null, events: [] });

emit(factory_path, 'threads', []);

emit(factory_path, 'status', idle_status([], true));

export const scene: Scene = {
	start: `/factories/${factory_id}/threads/${thread_id}`,
	handlers: {
		get_factory: () => factory,
		get_factories: () => ({ factories: [factory], can_create: true }),
		get_factory_thread: () => detail(),
		get_factory_project: () => project_detail(),
		get_projects: () => [project],
		get_project: () => ({
			project,
			saves: [save],
			version: project.head,
			files: files satisfies ProjectFile[],
		}),
		get_project_file: () => ({ text: cancel_page }),
		get_room_metrics: () => [],
		get_work_metrics: () => no_summary,
		get_work_breakdown: () => [],
		watch_project_preview: () => preview_view(),
		start_project_preview: () => {
			view.preview = make_preview('queued');
		},
	},
	script: async (d) => {
		await d.wait(500);
		await run_it(d);
		await open_site(d);
		await cancel_booking(d);
	},
};

async function run_it(d: Director) {
	const card = 'section[aria-label="Project"]';

	if (d.phone) await d.click('text=Team and project');
	await d.zoom(card, 1.7, 700);
	await d.click('text=Run it');
	await d.wait(500);
	await d.zoom_to(await preview_panel(d), 1.9, 600);

	for (const status of [
		'sandbox',
		'installing',
		'starting',
	] as const) {
		view.preview = make_preview(status);
		await d.wait(900);
	}

	view.preview = make_preview('running');
	await d.wait(500);
}

async function preview_panel(d: Director) {
	const title = await d.find('text=See it running');
	const panel = title.closest('section') ?? title;

	panel.scrollIntoView({ block: 'end' });
	await d.wait(100);

	return panel;
}

async function open_site(d: Director) {
	await d.zoom_to(await preview_panel(d), 1.9, 400);
	await d.click('text=Open the running site');
	await d.wide(60);
	await d.open_tab('Cancel your stay', site_address, site_page);
}

async function cancel_booking(d: Director) {
	await d.zoom('tab:main', 1.4, 600);
	await d.click('tab:input');
	await d.type('BK-2041', 70);
	await d.click('tab:text=Cancel booking');
	await d.find('tab:.done');
	await d.zoom('tab:.done', 1.5, 600);
	await d.wait(1500);
}
