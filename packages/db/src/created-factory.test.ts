import { expect, test } from 'vitest';
import { run_factory_id } from './created-factory.ts';

test('a run always gets the same factory ID, shaped as a UUID, and another run another', () => {
	const run = '4c1eda2d-e4ae-4240-8db8-2c7808f58e70';
	const id = run_factory_id(run);

	expect(id).toBe(run_factory_id(run));
	expect(id).toMatch(
		/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
	);
	expect(id).not.toBe(run);
	expect(
		run_factory_id('5c1eda2d-e4ae-4240-8db8-2c7808f58e70'),
	).not.toBe(id);
});
