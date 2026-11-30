import { readFileSync } from 'node:fs';

const declared =
	/^export const (\w+) =\s*(query\.live|query|form|command)\b/gm;

/** The remote functions a `*.remote.ts` declares, and their kinds. */
export const remote_functions = (source: string) =>
	[...source.matchAll(declared)].map(([, name = '', kind = '']) => ({
		name,
		kind: kind === 'query.live' ? 'query' : kind,
	}));

/** A module with stand-ins of the same names, from `kit`. */
export const remote_source = (file: string, kit: string) =>
	[
		`import { fake_query, fake_form, fake_command } from '${kit}';`,
		...remote_functions(readFileSync(file, 'utf8')).map(
			({ name, kind }) =>
				`export const ${name} = fake_${kind}('${name}');`,
		),
	].join('\n');
