import type { WorkspaceModel } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	all_switched,
	allowance_change,
	availability,
	availability_variant,
	available,
	has_unsaved,
	is_allowed,
	usable,
} from './model-allowance.ts';

const model = (
	id: string,
	state: Pick<WorkspaceModel, 'available' | 'allowed'>,
): WorkspaceModel => ({
	id,
	label: id,
	adapter: 'openai',
	connection_id: 'connection',
	...state,
});

const on = model('on', { available: true, allowed: true });

const off = model('off', { available: true, allowed: false });

const unchecked = model('unchecked', {
	available: null,
	allowed: true,
});

const gone = model('gone', { available: false, allowed: true });
const models = [on, off, unchecked, gone];

test('a model is available unless its provider said it is not', () => {
	expect(models.map(available)).toEqual([true, true, true, false]);
});

test('a model is usable when it is available and allowed', () => {
	expect(models.map(usable)).toEqual([true, false, true, false]);
});

test('a draft change overrides what is saved, but never allows an unavailable model', () => {
	expect(is_allowed(on, {})).toBe(true);
	expect(is_allowed(off, {})).toBe(false);
	expect(is_allowed(off, { off: true })).toBe(true);
	expect(is_allowed(on, { on: false })).toBe(false);
	expect(is_allowed(gone, { gone: true })).toBe(false);
});

test('a draft is unsaved only when it differs from what is saved', () => {
	expect(has_unsaved(models, {})).toBe(false);
	expect(has_unsaved(models, { on: true, off: false })).toBe(false);
	expect(has_unsaved(models, { off: true })).toBe(true);
	expect(has_unsaved(models, { other: true })).toBe(false);
});

test('switching all on or off covers the available models only', () => {
	expect(all_switched(models, true)).toEqual({
		on: true,
		off: true,
		unchecked: true,
	});
	expect(all_switched(models, false)).toEqual({
		on: false,
		off: false,
		unchecked: false,
	});
});

test('every available model on is saved as allow all', () => {
	expect(allowance_change(models, { off: true })).toEqual({
		all: true,
	});
	expect(
		allowance_change(models, all_switched(models, true)),
	).toEqual({
		all: true,
	});
	expect(allowance_change([on, unchecked, gone], {})).toEqual({
		all: true,
	});
});

test('anything less is saved as the list of models that are on', () => {
	expect(allowance_change(models, {})).toEqual({
		all: false,
		model_ids: ['on', 'unchecked'],
	});
	expect(allowance_change(models, { on: false, off: true })).toEqual({
		all: false,
		model_ids: ['off', 'unchecked'],
	});
	expect(
		allowance_change(models, all_switched(models, false)),
	).toEqual({
		all: false,
		model_ids: [],
	});
});

test('availability reads as checked, not checked or not available', () => {
	expect(models.map(availability)).toEqual([
		'Available',
		'Available',
		'Not checked',
		'Not available',
	]);
	expect(models.map(availability_variant)).toEqual([
		'secondary',
		'secondary',
		'outline',
		'destructive',
	]);
});
