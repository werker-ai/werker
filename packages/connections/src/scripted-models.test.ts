import { expect, test } from 'vitest';
import { scripted_models } from './scripted-models.ts';

test('a scripted model collection has one model and has made no calls', () => {
	const scripted = scripted_models([{ say: 'Hello.' }]);

	expect(scripted.provider).toBeTruthy();
	expect(scripted.model_id).toBeTruthy();
	expect(
		scripted.models.getProviders().map((provider) => provider.id),
	).toEqual([scripted.provider]);
	expect(scripted.calls()).toBe(0);
});
