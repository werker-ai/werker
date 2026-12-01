import { app_map } from './app-map.generated.ts';
import { dependency_columns, is_implied } from './layout.ts';
import type { MapKind, MapLink, MapStage } from './types.ts';

export type PackageName = keyof typeof app_map;

const names = Object.keys(app_map).filter(
	(name): name is PackageName => name in app_map,
);

const depends_on: Record<string, readonly string[]> =
	Object.fromEntries(
		names.map((name) => [name, app_map[name].depends_on]),
	);

/** The apps are drawn as what they are on the process map. */
const kinds: Partial<Record<PackageName, MapKind>> = {
	'@werkerai/app': 'app',
	'@werkerai/cli': 'app',
	'@werkerai/site': 'app',
	'@werkerai/worker': 'worker',
};

const folder = (name: PackageName) => {
	const short = name.replace('@werkerai/', '');

	return name in kinds ? `apps/${short}` : `packages/${short}`;
};

const places = dependency_columns(depends_on);

/**
 * The packages and what each may import, from the boundary policy
 * (`app-map.generated.ts`). Nothing here is written by hand except
 * where to read more, so a new package appears by itself.
 */
export const app_stages: readonly MapStage<PackageName>[] = names.map(
	(name) => ({
		id: name,
		kind: kinds[name] ?? 'package',
		row: places[name]?.row ?? 0,
		column: places[name]?.column ?? 0,
		owns: app_map[name].owns,
		sources:
			name in kinds
				? [
						`${folder(name)}/package.json`,
						'apps/site/src/content/docs/engineering/architecture.md',
					]
				: [
						`${folder(name)}/README.md`,
						'apps/site/src/content/docs/engineering/architecture.md',
					],
	}),
);

export const app_links: readonly MapLink<PackageName>[] =
	names.flatMap((from) =>
		app_map[from].depends_on.map((to) => ({
			from,
			to,
			implied: is_implied(depends_on, from, to),
		})),
	);

export const package_depends_on = (name: PackageName) =>
	app_map[name].depends_on;

export const package_runtime_agnostic = (name: PackageName) =>
	app_map[name].runtime_agnostic;
