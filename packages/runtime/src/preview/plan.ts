import { preview_file, type PreviewPlan } from '@werkerai/domain';
import * as v from 'valibot';

/** What a preview reads of a project's version to decide how to start it. */
export type PreviewSources = {
	/** Every file of the version, by path. */
	paths: readonly string[];
	/** The text of each of these files at the root, when it has one. */
	preview_file: string | null;
	package_json: string | null;
	requirements: string | null;
};

/** The files at a project's root a plan is read from. */
export const preview_source_files = {
	preview_file,
	package_json: 'package.json',
	requirements: 'requirements.txt',
} as const;

/** How to start a project, or why it cannot be started. */
export type PreviewPlanned =
	| { plan: PreviewPlan }
	| { problem: string };

const command = v.pipe(
	v.string(),
	v.trim(),
	v.minLength(1),
	v.maxLength(2000),
);

const port = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(65_535),
);

const file_schema = v.object({
	install: v.optional(v.nullable(command)),
	start: command,
	port,
});

const package_schema = v.object({
	scripts: v.optional(v.record(v.string(), v.string()), {}),
	dependencies: v.optional(v.record(v.string(), v.unknown()), {}),
	devDependencies: v.optional(v.record(v.string(), v.unknown()), {}),
});

function parsed<Schema extends v.GenericSchema>(
	schema: Schema,
	text: string,
) {
	return v.safeParse(v.pipe(v.string(), v.parseJson(), schema), text);
}

/** The preview file's own plan, or what is wrong with the file. */
function from_file(text: string): PreviewPlanned {
	const read = parsed(file_schema, text);

	if (!read.success)
		return {
			problem: `${preview_file} could not be read: ${read.issues[0].message} It needs "start" (a command) and "port" (a number), and may have "install".`,
		};

	return {
		plan: {
			source: 'file',
			install: read.output.install ?? null,
			start: read.output.start,
			port: read.output.port,
			assumed: null,
		},
	};
}

/** The scripts a preview tries, in this order. */
const script_names = ['dev', 'start', 'preview'] as const;

/** The port a script names itself, such as `--port 4000` or `PORT=4000`. */
function named_port(script: string) {
	const found = /(?:--port[ =]|-p |\bPORT=)(\d{2,5})\b/.exec(script);
	const value = found ? Number(found[1]) : 0;

	return value >= 1 && value <= 65_535 ? value : null;
}

/**
 * Arguments that make a known dev server listen for other machines on
 * `port`; none for a script that is not one of them, which gets
 * `HOST` and `PORT` only.
 */
function server_arguments(
	script: string,
	chosen: number,
	named: boolean,
) {
	if (/\bnext\b/.test(script))
		return named ? ' -- -H 0.0.0.0' : ` -- -H 0.0.0.0 -p ${chosen}`;

	if (/\b(vite|astro)\b/.test(script))
		return named
			? ' -- --host 0.0.0.0'
			: ` -- --host 0.0.0.0 --port ${chosen}`;

	return '';
}

/** A Node project started by one of its scripts; null without one. */
function from_package(text: string): PreviewPlan | null {
	const read = parsed(package_schema, text);

	if (!read.success) return null;

	const name = script_names.find((candidate) =>
		read.output.scripts[candidate]?.trim(),
	);

	if (!name) return null;

	const script = read.output.scripts[name] ?? '';
	const named = named_port(script);
	const chosen = named ?? 3000;

	const installs =
		Object.keys(read.output.dependencies).length > 0 ||
		Object.keys(read.output.devDependencies).length > 0;

	const start = `npm run ${name}${server_arguments(script, chosen, named !== null)}`;

	return {
		source: 'package_json',
		install: installs ? 'npm install' : null,
		start,
		port: chosen,
		assumed: `Assumed from package.json: ${installs ? '“npm install”, then ' : ''}“${start}” on port ${chosen}${named === null ? ' (the script names no port)' : ''}.`,
	};
}

const python_entries = ['app.py', 'main.py', 'server.py'] as const;

/** How a Python entry file is served, by what the project requires. */
function python_start(entry: string, requirements: string) {
	const module_name = entry.replace(/\.py$/, '');

	const needs = (name: string) =>
		new RegExp(`^${name}\\b`, 'im').test(requirements);

	if (needs('streamlit'))
		return {
			start: `python3 -m streamlit run ${entry} --server.address 0.0.0.0 --server.port 8501 --server.headless true`,
			port: 8501,
		};

	if (needs('fastapi') || needs('uvicorn'))
		return {
			start: `python3 -m uvicorn ${module_name}:app --host 0.0.0.0 --port 8000`,
			port: 8000,
		};

	if (needs('flask'))
		return {
			start: `python3 -m flask --app ${module_name} run --host 0.0.0.0 --port 5000`,
			port: 5000,
		};

	return { start: `python3 ${entry}`, port: 8000 };
}

/** A Python app at the project's root; null when there is none. */
function from_python(sources: PreviewSources): PreviewPlan | null {
	const has = (path: string) => sources.paths.includes(path);

	const install =
		sources.requirements === null
			? null
			: 'python3 -m pip install -r requirements.txt';

	const django = has('manage.py');
	const entry = python_entries.find(has);

	if (!django && !entry) return null;

	const served = django
		? {
				start: 'python3 manage.py runserver 0.0.0.0:8000',
				port: 8000,
			}
		: python_start(entry ?? '', sources.requirements ?? '');

	return {
		source: 'python',
		install,
		...served,
		assumed: `Assumed a Python app: ${install ? `“${install}”, then ` : ''}“${served.start}” on port ${served.port}.`,
	};
}

/** Folders a built or plain site keeps its index.html in, after the root. */
const static_folders = ['public', 'dist', 'build', 'site', 'www'];

const static_port = 8080;

/**
 * A static file server in Node's built-ins, started as
 * `node -e '<this>' <folder> <port>`. It holds no single quote, so it
 * can sit inside one pair in a shell command.
 */
const node_static_server = [
	'const http=require("http"),fs=require("fs"),path=require("path");',
	'const root=path.resolve(process.argv[1]),port=Number(process.argv[2]);',
	'const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".ico":"image/x-icon",".txt":"text/plain; charset=utf-8",".csv":"text/csv; charset=utf-8",".wasm":"application/wasm",".woff2":"font/woff2"};',
	'http.createServer((req,res)=>{',
	'let name;try{name=decodeURIComponent(new URL(req.url,"http://x").pathname)}catch{res.writeHead(400).end();return}',
	'let file=path.join(root,name);',
	'if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return}',
	'fs.stat(file,(missing,stat)=>{',
	'if(!missing&&stat.isDirectory())file=path.join(file,"index.html");',
	'fs.readFile(file,(failed,data)=>{',
	'if(failed){res.writeHead(404,{"content-type":"text/plain"}).end("Not found");return}',
	'res.writeHead(200,{"content-type":types[path.extname(file).toLowerCase()]||"application/octet-stream"}).end(data)',
	'})})}).listen(port,"0.0.0.0");',
].join('');

/**
 * Serves `folder` with whichever of Node and Python the image has;
 * says so and fails when it has neither.
 */
export function static_server_command(folder: string, on: number) {
	return [
		`if command -v node >/dev/null 2>&1; then exec node -e '${node_static_server}' ${folder} ${on}`,
		`elif command -v python3 >/dev/null 2>&1; then exec python3 -m http.server ${on} --bind 0.0.0.0 --directory ${folder}`,
		`else echo "This sandbox image has neither node nor python3 to serve the files." >&2; exit 127; fi`,
	].join('\n');
}

/** A site of plain files with an index.html; null when there is none. */
function from_static(sources: PreviewSources): PreviewPlan | null {
	const folder = sources.paths.includes('index.html')
		? '.'
		: static_folders.find((name) =>
				sources.paths.includes(`${name}/index.html`),
			);

	if (!folder) return null;

	const where =
		folder === '.' ? 'the project’s files' : `the ${folder} folder`;

	return {
		source: 'static',
		install: null,
		start: static_server_command(folder, static_port),
		port: static_port,
		assumed: `Assumed a site of plain files: ${where} served as they are on port ${static_port}.`,
	};
}

/**
 * How to start a project's version: what its preview file says, or,
 * without one, a package.json script, a Python app, or plain files
 * with an index.html, in that order, saying what was assumed. A
 * problem, as a sentence for the person, when the file cannot be read
 * or nothing can be started.
 */
export function plan_preview(
	sources: PreviewSources,
): PreviewPlanned {
	if (sources.preview_file !== null)
		return from_file(sources.preview_file);

	const plan =
		(sources.package_json === null
			? null
			: from_package(sources.package_json)) ??
		from_python(sources) ??
		from_static(sources);

	if (plan) return { plan };

	return {
		problem: `Nothing here can be started: the project has no ${preview_file}, no package.json with a dev, start or preview script, no Python app (app.py, main.py, server.py or manage.py) and no index.html.`,
	};
}
