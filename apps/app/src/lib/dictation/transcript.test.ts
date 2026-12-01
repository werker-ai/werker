import { expect, test } from 'vitest';
import {
	empty_transcript,
	ends_item,
	heard,
	read_transcription_event,
	spoken,
	with_spoken,
} from './transcript.js';

const prefix = 'conversation.item.input_audio_transcription.';

const delta = (item_id: string, text: string) =>
	({ type: `${prefix}delta`, item_id, delta: text }) as const;

const completed = (item_id: string, transcript: string) =>
	({ type: `${prefix}completed`, item_id, transcript }) as const;

const failed = (item_id: string) =>
	({ type: `${prefix}failed`, item_id }) as const;

test('deltas build an item word by word and its final text replaces them', () => {
	let transcript = heard(empty_transcript, delta('a', 'Check the'));

	transcript = heard(transcript, delta('a', ' sight'));
	expect(spoken(transcript)).toBe('Check the sight');
	transcript = heard(transcript, completed('a', 'Check the site.'));
	expect(spoken(transcript)).toBe('Check the site.');
});

test('items stay in the order they were first heard', () => {
	let transcript = heard(empty_transcript, delta('a', 'First.'));

	transcript = heard(transcript, delta('b', 'Second'));
	transcript = heard(transcript, completed('a', 'First one.'));
	expect(spoken(transcript)).toBe('First one. Second');
});

test('reads transcription events and skips every other message', () => {
	expect(
		read_transcription_event(
			JSON.stringify({ ...delta('a', 'Hi'), content_index: 0 }),
		),
	).toEqual(delta('a', 'Hi'));
	expect(
		read_transcription_event(JSON.stringify(completed('a', 'Hi.'))),
	).toEqual(completed('a', 'Hi.'));
	expect(
		read_transcription_event('{"type":"session.updated"}'),
	).toBeUndefined();
	expect(
		read_transcription_event(
			JSON.stringify({ ...delta('a', 'x'), delta: 3 }),
		),
	).toBeUndefined();
	expect(read_transcription_event('not json')).toBeUndefined();
});

test('a failed item keeps what was heard', () => {
	const transcript = heard(empty_transcript, delta('a', 'Hello'));

	expect(heard(transcript, failed('a'))).toBe(transcript);
});

test('what was heard follows what the box already held', () => {
	const transcript = heard(
		empty_transcript,
		delta('a', ' every Monday'),
	);

	expect(with_spoken('', transcript)).toBe('every Monday');
	expect(with_spoken('List the PRs', transcript)).toBe(
		'List the PRs every Monday',
	);
	expect(with_spoken('List the PRs\n', transcript)).toBe(
		'List the PRs\nevery Monday',
	);
	expect(with_spoken('Unchanged', empty_transcript)).toBe(
		'Unchanged',
	);
});

test('a completed or failed item ends a stretch of speech', () => {
	expect(ends_item(completed('a', 'Done.'))).toBe(true);
	expect(ends_item(failed('a'))).toBe(true);
	expect(ends_item(delta('a', 'x'))).toBe(false);
});
