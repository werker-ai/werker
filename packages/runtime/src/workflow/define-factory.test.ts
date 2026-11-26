import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { expect, test, vi } from 'vitest';
import { define_factory_tool } from './define-factory.ts';
import { generate_instructions } from './generate-brief.ts';
import type { FactoryCreation } from './types.ts';

type Execute = ReturnType<typeof define_factory_tool>['execute'];

// SAFETY: define_factory does not read the harness API.
const api = {} as Parameters<Execute>[1];

const factories = () => {
	const create = vi.fn<FactoryCreation['create']>(async () => {});

	const store: FactoryCreation = {
		create,
		created: async () => null,
	};

	return { store, create };
};

test('define_factory creates the team, trimmed, and ends creation', async () => {
	const { store, create } = factories();

	const result = await define_factory_tool(store).execute(
		{ name: ' Briefings ', description: ' Research competitors. ' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(create).toHaveBeenCalledWith({
		name: 'Briefings',
		description: 'Research competitors.',
	});
	expect(result.control).toEqual({ terminate: true });
});

test('define_factory refuses a team without a name or a description, and a run that cannot make one', async () => {
	const { store, create } = factories();

	await expect(
		define_factory_tool(store).execute(
			{ name: 'Briefings', description: '  ' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('needs a name and a description');
	expect(create).not.toHaveBeenCalled();
	await expect(
		define_factory_tool(undefined).execute(
			{ name: 'Briefings', description: 'Research.' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('cannot be created here');
});

test('the brief offers a team only where the run can make one', () => {
	const brief = (teams: boolean) =>
		generate_instructions(
			'- shell',
			[],
			{
				time_zone: null,
				connections: [],
				readiness: () => [],
				images: [],
			},
			{ extensions: [], tools: [] },
			{ teams },
		);

	expect(brief(true)).toContain('define_factory');
	expect(brief(false)).not.toContain('define_factory');
});
