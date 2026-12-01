import { expect, test } from 'vitest';
import { operation_catalog } from './catalog.ts';
import { operations } from './index.ts';

test('every operation is listed with what it takes', () => {
	const catalog = operation_catalog();

	expect(catalog.map(({ name }) => name)).toEqual(
		operations.map(({ name }) => name),
	);
	expect(
		catalog.find(({ name }) => name === 'runs.start'),
	).toMatchObject({
		kind: 'write',
		input: {
			type: 'object',
			properties: {
				description: { type: 'string' },
				kind: { enum: ['agent', 'workflow', 'factory'] },
			},
			required: ['description', 'model_id'],
		},
	});
});
