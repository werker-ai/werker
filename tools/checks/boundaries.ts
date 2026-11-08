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
import { collect_imports } from './source.ts';

type Manifest = {
	name: string;
	exports?: string | Record<string, unknown>;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
};

type Workspace = {
	path: string;
	manifest: Manifest;
};

export type BoundaryIssue = {
	file: string;
	line: number;
	message: string;
};

const dependency_policy: Record<string, readonly string[]> = {
	'@werkerai/domain': [],
	'@werkerai/rules': ['@werkerai/domain'],
};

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
		manifest: JSON.parse(
			readFileSync(resolve(path, 'package.json'), 'utf8'),
		) as Manifest,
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

function public_entrypoint(manifest: Manifest, subpath: string) {
	const entries = manifest.exports;
	if (!entries) return false;
	if (typeof entries === 'string') return subpath === '.';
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

export function inspect_boundaries(root: string) {
	const workspaces = workspaces_in(root);
	const packages = new Map(
		workspaces.map((workspace) => [
			workspace.manifest.name,
			workspace,
		]),
	);
	const issues: BoundaryIssue[] = [];
	let source_count = 0;

	for (const workspace of workspaces) {
		const { manifest, path } = workspace;
		const dependencies = {
			...manifest.dependencies,
			...manifest.devDependencies,
			...manifest.optionalDependencies,
			...manifest.peerDependencies,
		};
		const allowed = dependency_policy[manifest.name];
		const manifest_file = relative(
			root,
			resolve(path, 'package.json'),
		);
		for (const name of Object.keys(dependencies)) {
			if (allowed && packages.has(name) && !allowed.includes(name)) {
				issues.push({
					file: manifest_file,
					line: 1,
					message: `${manifest.name} must not depend on ${name}.`,
				});
			}
		}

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
			try {
				imports = collect_imports(file, readFileSync(file, 'utf8'));
			} catch (error) {
				report(1, `Could not parse imports: ${String(error)}`);
				continue;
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
					allowed &&
					isBuiltin(specifier) &&
					!/\.(test|spec)\.[jt]sx?$/.test(file)
				) {
					report(
						line,
						`${manifest.name} is runtime-agnostic; Node built-ins belong outside domain and rules.`,
					);
				}
				if (!specifier.startsWith('@werkerai/')) continue;
				const parts = specifier.split('/');
				const name = parts.slice(0, 2).join('/');
				const target = packages.get(name);
				if (!target) {
					report(line, `Unknown workspace ${name}.`);
					continue;
				}
				if (within(resolve(root, 'apps'), target.path)) {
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
	return { issues, source_count };
}
