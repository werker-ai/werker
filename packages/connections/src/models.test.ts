import { adapter_offers_model } from '@werkerai/connections';
import { expect, test } from 'vitest';

test('accepts a model in the adapter catalogue', () => {
	expect(adapter_offers_model('openai', 'gpt-5.6-luna')).toBe(true);
});

test('rejects a model the adapter does not list', () => {
	expect(adapter_offers_model('fireworks', 'gpt-5.6-luna')).toBe(
		false,
	);
});

test('rejects an unknown adapter', () => {
	expect(adapter_offers_model('nope', 'gpt-5.6-luna')).toBe(false);
});

test('checks classifier models separately from chat models', () => {
	expect(
		adapter_offers_model('typesafe', 'jev-latest', 'classifier'),
	).toBe(true);
	expect(adapter_offers_model('typesafe', 'jev-latest')).toBe(false);
	expect(
		adapter_offers_model('openai', 'gpt-5.6-luna', 'classifier'),
	).toBe(false);
});
