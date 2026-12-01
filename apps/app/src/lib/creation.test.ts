import type { RunEvent, RunEventData } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { creation_view, saved_page } from './creation.js';

let next_id = 1;

const event = (data: RunEventData | null): RunEvent => ({
	id: next_id++,
	at: '2026-11-23T12:00:00.000Z',
	kind: 'creation',
	text: 'text is not read',
	data,
});

const line = (
	id: string,
	kind: Extract<RunEventData, { type: 'creation' }>['kind'],
	text: string,
	done: boolean,
) => event({ type: 'creation', line: id, kind, text, done });

test('a queued request has not started and shows nothing', () => {
	expect(creation_view([], 'queued')).toEqual({
		stage: 'queued',
		started: false,
		lines: [],
		saved_steps: null,
		refused: null,
		factory: null,
	});
});

test('a line that grows is one line, in the place it first appeared', () => {
	const view = creation_view(
		[
			event({ type: 'generating' }),
			line('0.0.0', 'saying', 'Read', false),
			line('0.0.1', 'saying', 'Checking', false),
			line('0.0.0', 'saying', 'Reading the request.', true),
			line('0.0.1', 'saying', 'Checking what is connected', false),
		],
		'running',
	);

	expect(view.stage).toBe('working');
	expect(view.started).toBe(true);
	expect(
		view.lines.map(({ line, text, live }) => [line, text, live]),
	).toEqual([
		['0.0.0', 'Reading the request.', false],
		['0.0.1', 'Checking what is connected', true],
	]);
});

test('only the newest unfinished line of a working creation is live', () => {
	const events = [
		line('a', 'saying', 'First', false),
		line('b', 'saying', 'Second', false),
	];

	expect(
		creation_view(events, 'running').lines.map((item) => item.live),
	).toEqual([false, true]);
	expect(
		creation_view(events, 'needs_input').lines.map(
			(item) => item.live,
		),
	).toEqual([false, false]);
});

test('looking lists what was read, and an empty finished line is dropped', () => {
	const view = creation_view(
		[
			line('a', 'thinking', '  ', true),
			event({
				type: 'creation',
				line: 'b',
				kind: 'looking',
				text: '',
				done: true,
				looked: [{ connection: null }, { connection: 'Svelte' }],
			}),
		],
		'running',
	);

	expect(view.lines).toEqual([
		{
			line: 'b',
			kind: 'looking',
			text: '',
			live: false,
			looked: [null, 'Svelte'],
			since: '2026-11-23T12:00:00.000Z',
		},
	]);
});

test('thinking shows only while it lasts, from when it began, and never its text', () => {
	const begun = {
		...line('a', 'thinking', '', false),
		at: '2026-11-23T12:00:00.000Z',
	};

	// Runs before 2026-11-29 stored what the model thought.
	const stored = {
		...line('a', 'thinking', 'Hmm, actually…', false),
		at: '2026-11-23T12:00:09.000Z',
	};

	expect(creation_view([begun, stored], 'running').lines).toEqual([
		{
			line: 'a',
			kind: 'thinking',
			text: '',
			live: true,
			looked: [],
			since: '2026-11-23T12:00:00.000Z',
		},
	]);
	expect(
		creation_view(
			[begun, stored, line('b', 'saying', 'Checking', false)],
			'running',
		).lines.map((item) => item.kind),
	).toEqual(['saying']);
});

test('a team made instead of an agent or workflow is saved, and its factory page takes over', () => {
	const made = event({
		type: 'factory',
		factory_id: 'f-1',
		name: 'Briefings',
	});

	const view = creation_view([made], 'running');

	expect(view.stage).toBe('saved');
	expect(view.factory).toEqual({ id: 'f-1', name: 'Briefings' });
	expect(saved_page('r-1', made)).toBe('/factories/f-1');
	expect(
		saved_page('r-1', event({ type: 'generated', steps: [] })),
	).toBe('/runs/r-1');
	expect(saved_page('r-1', event({ type: 'generating' }))).toBeNull();
});

test('the stage follows the run: asking, saved, failed with why, stopped', () => {
	const asked = [line('a', 'asked', 'Sites: which sites?', true)];

	expect(creation_view(asked, 'needs_input').stage).toBe('asking');
	expect(creation_view(asked, 'queued').stage).toBe('queued');

	const saved = creation_view(
		[
			event({
				type: 'generated',
				steps: [
					{ name: 'One', instructions: 'Do one' },
					{ name: 'Two', instructions: 'Do two' },
				],
			}),
		],
		'running',
	);

	expect(saved.stage).toBe('saved');
	expect(saved.saved_steps).toBe(2);

	const failed = creation_view(
		[line('r', 'refused', 'There is no email connection.', true)],
		'failed',
	);

	expect(failed.stage).toBe('failed');
	expect(failed.refused).toBe('There is no email connection.');
	expect(failed.lines).toEqual([]);
	expect(creation_view([], 'cancelled').stage).toBe('stopped');
});
