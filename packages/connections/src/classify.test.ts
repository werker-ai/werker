import { classify_implementations } from '@werkerai/connections';
import { expect, test } from 'vitest';

const typesafe = classify_implementations.find(
	(implementation) => implementation.adapter === 'typesafe',
)!;

const connection = { id: 'c1', adapter: 'typesafe' };

test('classify@1 needs a key and a bound classifier model', () => {
	expect(typesafe).toMatchObject({ name: 'classify', version: '1' });
	expect(() =>
		typesafe.create({
			connection,
			secret: undefined,
			model_id: 'jev-latest',
		}),
	).toThrow(/no key/);
	expect(() =>
		typesafe.create({ connection, secret: 'k', model_id: undefined }),
	).toThrow(/no model/);
	expect(() =>
		typesafe.create({
			connection,
			secret: 'k',
			model_id: 'gpt-5.6-luna',
		}),
	).toThrow(/no classifier gpt-5.6-luna/);
});
