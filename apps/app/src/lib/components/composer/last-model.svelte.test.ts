import { beforeEach, expect, test } from 'vitest';
import { keep_model, last_model } from './last-model.ts';

const offered = [{ id: 'openai/luna' }, { id: 'fireworks/deepseek' }];

beforeEach(() => localStorage.clear());

test('the model last picked is offered first next time', () => {
	expect(last_model(offered)).toBeNull();

	keep_model('fireworks/deepseek');

	expect(last_model(offered)).toBe('fireworks/deepseek');
});

test('a kept model no longer offered is ignored', () => {
	keep_model('gone/model');

	expect(last_model(offered)).toBeNull();
});
