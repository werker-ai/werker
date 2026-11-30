import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import {
	dirname,
	extname,
	isAbsolute,
	relative,
	resolve,
	sep,
} from 'node:path';
import * as v from 'valibot';
import { prefix_group_issues } from './layout.ts';
import { naming_issues } from './naming.ts';
import {
	external_owners,
	sql_owner,
	vendored_paths,
	workspace_policy,
	type WorkspacePolicy,
} from './policy.ts';
import {
	define_tool_lines,
	define_tool_message,
	tool_definer,
	tool_scope,
} from './registry.ts';
import {
	effect_lines,
	in_runes_scope,
	no_effect_message,
} from './runes.ts';
import {
	oversized,
	size_issues,
	type Oversized,
	type SizeBaseline,
} from './size.ts';
import { collect_imports } from './source.ts';
import {
	nested_ternary_lines,
	nested_ternary_message,
} from './ternaries.ts';

const policies = new Map<string, WorkspacePolicy>(
	Object.entries(workspace_policy),
);

const dependency_map = v.optional(v.record(v.string(), v.string()));

/** The parts of a package.json the checks read. */
const manifest_schema = v.object({
	name: v.string(),
	exports: v.optional(
		v.union([v.string(), v.record(v.string(), v.unknown())]),
	),
	dependencies: dependency_map,
	devDependencies: dependency_map,
	optionalDependencies: dependency_map,
	peerDependencies: dependency_map,
});

export type Manifest = v.InferOutput<typeof manifest_schema>;

type Workspace = {
	path: string;
	manifest: Manifest;
};

export type BoundaryIssue = {
	file: string;
	line: number;
	message: string;
};

/** The npm package a bare import specifier refers to. */
function package_of(specifier: string) {
	const parts = specifier.split('/');

	return specifier.startsWith('@')
		? parts.slice(0, 2).join('/')
		: parts[0]!;
}

/** Why `workspace` may not use third-party `name`, or undefined. */
function external_violation(workspace: string, name: string) {
	for (const rule of external_owners) {
		const matches =
			rule.package instanceof RegExp
				? rule.package.test(name)
				: rule.package === name;

		if (!matches) continue;

		// The first matching rule decides, so specific rules come first.
		return rule.owners.includes(workspace)
			? undefined
			: `${name} belongs to ${rule.owners.join(', ')}: ${rule.reason}.`;
	}

	return undefined;
}

function sql_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			if (entry.isDirectory()) return sql_files(path);

			return extname(path) === '.sql' ? [path] : [];
		},
	);
}

const ignored = new Set([
	'node_modules',
	'.git',
	'.svelte-kit',
	'build',
	'dist',
	'coverage',
	'test-results',
	'playwright-report',
]);

function source_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			if (entry.isDirectory()) return source_files(path);

			return ['.ts', '.tsx', '.js', '.jsx', '.svelte'].includes(
				extname(path),
			)
				? [path]
				: [];
		},
	);
}

function load_workspace(path: string): Workspace {
	return {
		path,
		manifest: v.parse(
			manifest_schema,
			JSON.parse(readFileSync(resolve(path, 'package.json'), 'utf8')),
		),
	};
}

function workspaces_in(root: string) {
	const workspaces = [load_workspace(root)];

	for (const group of ['apps', 'packages']) {
		const path = resolve(root, group);

		if (!existsSync(path)) continue;

		for (const entry of readdirSync(path, { withFileTypes: true })) {
			const directory = resolve(path, entry.name);

			if (
				entry.isDirectory() &&
				existsSync(resolve(directory, 'package.json'))
			) {
				workspaces.push(load_workspace(directory));
			}
		}
	}

	return workspaces;
}

function within(directory: string, file: string) {
	const path = relative(directory, file);

	return (
		path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
	);
}

/** Whether `target` is an app the importing workspace may not import. */
function private_app(
	root: string,
	target: Workspace,
	policy?: WorkspacePolicy,
) {
	return (
		within(resolve(root, 'apps'), target.path) &&
		!policy?.apps?.includes(target.manifest.name)
	);
}

function public_entrypoint(manifest: Manifest, subpath: string) {
	const entries = manifest.exports;

	if (!entries) return false;

	if (v.is(v.string(), entries)) return subpath === '.';
	const keys = Object.keys(entries);

	if (!keys.some((key) => key.startsWith('.')))
		return subpath === '.';

	return keys.some((key) => {
		const wildcard = key.indexOf('*');

		return wildcard < 0
			? key === subpath
			: subpath.startsWith(key.slice(0, wildcard)) &&
					subpath.endsWith(key.slice(wildcard + 1));
	});
}

/** A manifest's dependencies that its policy or an owner rule forbids. */
function dependency_issues(
	manifest: Manifest,
	manifest_file: string,
	packages: ReadonlyMap<string, Workspace>,
): BoundaryIssue[] {
	const issues: BoundaryIssue[] = [];
	const allowed = policies.get(manifest.name)?.workspaces;

	const dependencies = {
		...manifest.dependencies,
		...manifest.devDependencies,
		...manifest.optionalDependencies,
		...manifest.peerDependencies,
	};

	for (const name of Object.keys(dependencies)) {
		if (allowed && packages.has(name) && !allowed.includes(name)) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: `${manifest.name} must not depend on ${name}.`,
			});
		}

		const external = packages.has(name)
			? undefined
			: external_violation(manifest.name, name);

		if (external) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: external,
			});
		}
	}

	return issues;
}

export function inspect_boundaries(
	root: string,
	size_baseline: SizeBaseline = {},
) {
	const workspaces = workspaces_in(root);

	const packages = new Map(
		workspaces.map((workspace) => [
			workspace.manifest.name,
			workspace,
		]),
	);

	const issues: BoundaryIssue[] = [];
	const too_long: Oversized[] = [];
	const owned: string[] = [];
	let source_count = 0;

	for (const workspace of workspaces) {
		const { manifest, path } = workspace;

		const dependencies = {
			...manifest.dependencies,
			...manifest.devDependencies,
			...manifest.optionalDependencies,
			...manifest.peerDependencies,
		};

		const policy = policies.get(manifest.name);
		const allowed = policy?.workspaces;

		const manifest_file = relative(
			root,
			resolve(path, 'package.json'),
		);

		if (!policy) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: `${manifest.name} has no boundary policy; add it to tools/checks/policy.ts.`,
			});
		}

		issues.push(
			...dependency_issues(manifest, manifest_file, packages),
		);

		const files =
			path === root
				? [
						...source_files(resolve(root, 'tools')),
						...readdirSync(root)
							.filter((name) => name.endsWith('.config.ts'))
							.map((name) => resolve(root, name)),
					]
				: source_files(path);

		for (const file of files) {
			source_count++;

			const report = (line: number, message: string) => {
				issues.push({ file: relative(root, file), line, message });
			};

			let imports;
			const text = readFileSync(file, 'utf8');

			try {
				imports = collect_imports(file, text);
			} catch (error) {
				report(1, `Could not parse imports: ${String(error)}`);
				continue;
			}

			const vendored = vendored_paths.some((prefix) =>
				relative(root, file).startsWith(prefix),
			);

			if (!vendored) {
				for (const issue of naming_issues(file, text)) {
					report(issue.line, issue.message);
				}

				for (const line of nested_ternary_lines(file, text)) {
					report(line, nested_ternary_message);
				}

				too_long.push(...oversized(relative(root, file), text));
				owned.push(relative(root, file));
			}

			if (in_runes_scope(relative(root, file))) {
				for (const line of effect_lines(file, text)) {
					report(line, no_effect_message);
				}
			}

			if (
				relative(root, file).startsWith(tool_scope) &&
				relative(root, file) !== tool_definer
			) {
				for (const line of define_tool_lines(file, text)) {
					report(line, define_tool_message);
				}
			}

			for (const { specifier, line } of imports) {
				if (specifier.startsWith('.')) {
					if (!within(path, resolve(dirname(file), specifier))) {
						report(
							line,
							'Cross-workspace source import; use a public package entrypoint.',
						);
					}

					continue;
				}

				if (
					policy?.runtime_agnostic &&
					isBuiltin(specifier) &&
					!/\.(test|spec)\.[jt]sx?$/.test(file)
				) {
					report(
						line,
						`${manifest.name} is runtime-agnostic; Node built-ins belong outside domain and rules.`,
					);
				}

				if (!specifier.startsWith('@werkerai/')) {
					const external = isBuiltin(specifier)
						? undefined
						: external_violation(
								manifest.name,
								package_of(specifier),
							);

					if (external) report(line, external);
					continue;
				}

				const parts = specifier.split('/');
				const name = parts.slice(0, 2).join('/');
				const target = packages.get(name);

				if (!target) {
					report(line, `Unknown workspace ${name}.`);
					continue;
				}

				if (private_app(root, target, policy)) {
					report(
						line,
						'Application workspaces are not package APIs.',
					);
				}

				if (name !== manifest.name && !(name in dependencies)) {
					report(
						line,
						`Declare ${name} in ${manifest.name}'s dependencies.`,
					);
				}

				if (
					allowed &&
					name !== manifest.name &&
					!allowed.includes(name)
				) {
					report(line, `${manifest.name} must not import ${name}.`);
				}

				const subpath =
					parts.length === 2 ? '.' : './' + parts.slice(2).join('/');

				if (!public_entrypoint(target.manifest, subpath)) {
					report(
						line,
						`${specifier} is not a public package export.`,
					);
				}
			}
		}
	}

	for (const file of sql_files(root)) {
		const path = relative(root, file);

		if (!path.startsWith(sql_owner)) {
			issues.push({
				file: path,
				line: 1,
				message: `SQL belongs under ${sql_owner}; schema and migrations are owned by @werkerai/db.`,
			});
		}
	}

	issues.push(...size_issues(too_long, size_baseline));
	issues.push(...prefix_group_issues(owned));

	return { issues, source_count, too_long };
}
