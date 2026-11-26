/**
 * Copies shadcn-svelte primitives into packages/ui as owned code. There
 * is no shadcn-svelte CLI or components.json in this repo.
 *
 *   pnpm ui:add kbd drawer
 *   pnpm ui:add --main code-block   # unpublished, from GitHub main
 *   pnpm ui:add --force button      # overwrite an existing copy
 *
 * Fetches each item and its registry dependencies, writes files under
 * packages/ui/src, and prints the npm packages they need. It does not
 * edit package.json or the pnpm catalog.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import * as v from 'valibot';

const registry_file = v.object({
	target: v.string(),
	type: v.string(),
	content: v.string(),
});

/** One component in the shadcn-svelte registry. */
const registry_item = v.object({
	name: v.string(),
	dependencies: v.optional(v.array(v.string())),
	devDependencies: v.optional(v.array(v.string())),
	registryDependencies: v.optional(v.array(v.string())),
	files: v.optional(v.array(registry_file)),
});

type RegistryFile = v.InferOutput<typeof registry_file>;

type RegistryItem = v.InferOutput<typeof registry_item>;

const published = 'https://shadcn-svelte.com/registry';

const main =
	'https://raw.githubusercontent.com/huntabyte/shadcn-svelte/main/docs/static/registry/styles/vega';

const lib_root = join(import.meta.dirname, '../../packages/ui/src');

const args = process.argv.slice(2);
const from_main = args.includes('--main');
const force = args.includes('--force');
const names = args.filter((arg) => !arg.startsWith('--'));

if (names.length === 0) {
	console.error('Usage: pnpm ui:add [--main] [--force] <name>...');
	process.exit(1);
}

// utils.ts is written by hand (cn with clsx and tailwind-merge).
const skip = new Set(['utils']);

async function fetch_item(name: string): Promise<RegistryItem> {
	const urls = from_main
		? [`${main}/${name}.json`, `${published}/${name}.json`]
		: [`${published}/${name}.json`];

	for (const url of urls) {
		const response = await fetch(url);

		if (response.ok)
			return v.parse(registry_item, await response.json());
	}

	console.error(
		`${name} is not in the registry${from_main ? '' : '; try --main'}`,
	);
	process.exit(1);
}

function target_path(file: RegistryFile) {
	if (file.type === 'registry:hook')
		return join(lib_root, 'hooks', file.target);

	if (file.type === 'registry:lib')
		return join(lib_root, file.target);

	return join(lib_root, 'components/ui', file.target);
}

const items = new Map<string, RegistryItem>();
const queue = [...names];

while (queue.length > 0) {
	const name = queue.shift();

	if (!name || items.has(name) || skip.has(name)) continue;
	const item = await fetch_item(name);
	items.set(name, item);
	queue.push(...(item.registryDependencies ?? []));
}

const packages = new Set<string>();
const warnings: string[] = [];

for (const item of items.values()) {
	for (const dependency of [
		...(item.dependencies ?? []),
		...(item.devDependencies ?? []),
	])
		packages.add(dependency);

	for (const file of item.files ?? []) {
		const path = target_path(file);
		const shown = relative(process.cwd(), path);

		if (existsSync(path) && !force) {
			console.log(`kept     ${shown}`);
			continue;
		}

		const content = file.content
			.replaceAll('$UTILS$', '#lib/utils')
			.replaceAll('$UI$', '#lib/components/ui')
			.replaceAll('$HOOKS$', '#lib/hooks')
			.replaceAll('$LIB$', '#lib');

		if (/\$[A-Z]+\$/.test(content))
			warnings.push(`${shown}: unreplaced registry placeholder`);

		if (content.includes('IconPlaceholder'))
			warnings.push(
				`${shown}: IconPlaceholder; replace with @lucide/svelte icons`,
			);

		if (content.includes('$effect('))
			warnings.push(
				`${shown}: uses $effect, which Werker's Svelte code bans; rewrite it`,
			);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content);
		console.log(`wrote    ${shown}`);
	}
}

console.log(`\nItems: ${[...items.keys()].join(', ')}`);

if (packages.size > 0)
	console.log(
		`Packages (check pnpm-workspace.yaml catalog and packages/ui dependencies):\n  ${[...packages].join('\n  ')}`,
	);

for (const warning of warnings) console.warn(`warning: ${warning}`);
