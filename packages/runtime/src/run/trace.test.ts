import type { ConversationId } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';
import type { ConversationPlace } from '../spans.ts';
import { place_of } from './trace.ts';

// SAFETY: durable IDs are numbers branded by kind; the fixture makes
// its own.
const id = (value: number) => value as ConversationId;

const workflow = { steps: [{ name: 'Work', instructions: 'Task' }] };

const step = {
	kind: 'step',
	step_resume: 1,
	step_position: 0,
} as const;

const places = new Map<ConversationId, ConversationPlace>([
	[id(2), step],
]);

test('a conversation that said where it sits is placed there', () => {
	expect(place_of(places, { workflow, generate: false }, id(2))).toBe(
		step,
	);
});

test('in a run with a workflow, or one to generate, any other conversation is not placed', () => {
	const other = {
		kind: 'other',
		step_resume: null,
		step_position: null,
	};

	expect(
		place_of(places, { workflow, generate: false }, id(1)),
	).toEqual(other);
	expect(
		place_of(places, { workflow: null, generate: true }, id(1)),
	).toEqual(other);
});

test('a run without a workflow has its own conversation', () => {
	expect(
		place_of(places, { workflow: null, generate: false }, id(1)),
	).toEqual({ kind: 'run', step_resume: null, step_position: null });
});
