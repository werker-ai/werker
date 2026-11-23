import {
	model_adapters,
	sandbox_adapters,
} from '@werkerai/connections';
import { adapters } from '@werkerai/domain';
import { expect, test } from 'vitest';

const registry = 'packages/domain/src/registry.ts';

const of_kind = (kind: string) =>
	Object.entries(adapters)
		.filter(([, adapter]) => adapter.kind === kind)
		.map(([name]) => name);

test('every model adapter is listed in the registry', () => {
	expect(model_adapters(), `Update adapters in ${registry}`).toEqual(
		of_kind('model'),
	);
});

test('every sandbox adapter is listed in the registry', () => {
	expect(
		Object.keys(sandbox_adapters),
		`Update adapters in ${registry}`,
	).toEqual(of_kind('sandbox'));
});
