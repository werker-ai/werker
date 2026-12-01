import { external_owners, package_policy } from './policy.ts';

/** One package as the app map draws it. */
export type AppMapPackage = {
	/** Werker packages it may depend on and import. */
	readonly depends_on: readonly string[];
	/** Third-party packages only this package may use. */
	readonly owns: readonly string[];
	/** No Node built-ins outside tests. */
	readonly runtime_agnostic: boolean;
};

/** A pattern such as `/^@scope\//` reads as `@scope/*`. */
const package_name = (name: string | RegExp) =>
	name instanceof RegExp
		? `${name.source.replace(/^\^/, '').replace(/\\\//g, '/')}*`
		: name;

/** Tooling has a policy but is not part of the product. */
const tooling = new Set(['werker', '@werkerai/reels']);

/**
 * The package boundaries as data for the web app's map of the code.
 * The web app cannot import this file, so `app_map_source` writes the
 * result into it and `app-map.test.ts` fails when that copy is stale.
 */
export function app_map(): Record<string, AppMapPackage> {
	const policies: Record<
		string,
		{ packages: readonly string[]; runtime_agnostic?: boolean }
	> = package_policy;

	return Object.fromEntries(
		Object.entries(policies)
			.filter(([name]) => !tooling.has(name))
			.map(([name, policy]) => [
				name,
				{
					depends_on: policy.packages,
					owns: external_owners
						.filter((owner) => owner.owners.includes(name))
						.map((owner) => package_name(owner.package)),
					runtime_agnostic: policy.runtime_agnostic === true,
				},
			]),
	);
}

/** The file the web app imports: `apps/app/src/lib/maps/app-map.generated.ts`. */
export function app_map_source() {
	return `// Generated from tools/checks/policy.ts by \`pnpm docs:maps\`; do not edit.
export const app_map = ${JSON.stringify(app_map(), null, '\t')} as const;
`;
}
