import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import {
	plan_preview,
	static_server_command,
	type PreviewSources,
} from './plan.ts';
import { start_script, wait_outcome } from './scripts.ts';

const sources = (part: Partial<PreviewSources>): PreviewSources => ({
	paths: [],
	preview_file: null,
	package_json: null,
	requirements: null,
	...part,
});

const planned = (part: Partial<PreviewSources>) => {
	const result = plan_preview(sources(part));

	if ('problem' in result) throw new Error(result.problem);

	return result.plan;
};

const problem = (part: Partial<PreviewSources>) => {
	const result = plan_preview(sources(part));

	return 'problem' in result ? result.problem : null;
};

test('the preview file says how to start, and nothing is assumed', () => {
	expect(
		planned({
			preview_file:
				'{"install": "npm ci", "start": " node server.js ", "port": 4000}',
			// The file wins over anything that could be detected.
			package_json: '{"scripts": {"dev": "vite"}}',
			paths: ['index.html'],
		}),
	).toEqual({
		source: 'file',
		install: 'npm ci',
		start: 'node server.js',
		port: 4000,
		assumed: null,
	});
	expect(
		planned({ preview_file: '{"start": "x", "port": 80}' }).install,
	).toBeNull();
});

test.each([
	['not json', 'could not be read'],
	['{"port": 3000}', 'could not be read'],
	['{"start": "node a.js"}', 'could not be read'],
	['{"start": "node a.js", "port": 70000}', 'could not be read'],
	['{"start": "node a.js", "port": "3000"}', 'could not be read'],
	['{"start": "  ", "port": 3000}', 'could not be read'],
])(
	'a preview file that is wrong is a problem, not a guess: %s',
	(text, said) => {
		expect(
			problem({ preview_file: text, paths: ['index.html'] }),
		).toContain(said);
	},
);

test('a package.json script is started with its dependencies installed', () => {
	expect(
		planned({
			package_json: JSON.stringify({
				scripts: { start: 'node server.js', test: 'vitest' },
				dependencies: { express: '^5' },
			}),
		}),
	).toEqual({
		source: 'package_json',
		install: 'npm install',
		start: 'npm run start',
		port: 3000,
		assumed:
			'Assumed from package.json: “npm install”, then “npm run start” on port 3000 (the script names no port).',
	});
});

test('dev is tried before start and preview, a named port is kept, and a known dev server is told to listen for other machines', () => {
	const vite = planned({
		package_json: JSON.stringify({
			scripts: { preview: 'vite preview', dev: 'vite', start: 'x' },
		}),
	});

	expect(vite.start).toBe(
		'npm run dev -- --host 0.0.0.0 --port 3000',
	);
	expect(vite.install).toBeNull();

	const named = planned({
		package_json: '{"scripts": {"dev": "vite --port 5173"}}',
	});

	expect(named.start).toBe('npm run dev -- --host 0.0.0.0');
	expect(named.port).toBe(5173);
	expect(named.assumed).not.toContain('names no port');

	expect(
		planned({ package_json: '{"scripts": {"dev": "next dev"}}' })
			.start,
	).toBe('npm run dev -- -H 0.0.0.0 -p 3000');
	expect(
		planned({
			package_json: '{"scripts": {"start": "PORT=8123 node a.js"}}',
		}).port,
	).toBe(8123);
});

test('a package.json with no script to start falls through to what else is there', () => {
	expect(
		planned({
			package_json: '{"scripts": {"test": "vitest"}}',
			paths: ['package.json', 'index.html'],
		}).source,
	).toBe('static');
});

test('a Python app is started by what it requires', () => {
	expect(
		planned({
			paths: ['app.py', 'requirements.txt'],
			requirements: 'Flask==3.1\nrequests\n',
		}),
	).toMatchObject({
		source: 'python',
		install: 'python3 -m pip install -r requirements.txt',
		start:
			'python3 -m flask --app app run --host 0.0.0.0 --port 5000',
		port: 5000,
	});
	expect(
		planned({
			paths: ['main.py', 'requirements.txt'],
			requirements: 'fastapi\nuvicorn[standard]\n',
		}).start,
	).toBe('python3 -m uvicorn main:app --host 0.0.0.0 --port 8000');
	expect(
		planned({
			paths: ['app.py', 'requirements.txt'],
			requirements: 'streamlit\n',
		}).port,
	).toBe(8501);
	expect(planned({ paths: ['manage.py'] }).start).toBe(
		'python3 manage.py runserver 0.0.0.0:8000',
	);
	expect(planned({ paths: ['server.py'] })).toMatchObject({
		install: null,
		start: 'python3 server.py',
		port: 8000,
	});
});

test('plain files with an index.html are served as they are, from the root or a usual folder', () => {
	const root = planned({ paths: ['index.html', 'style.css'] });

	expect(root.source).toBe('static');
	expect(root.install).toBeNull();
	expect(root.port).toBe(8080);
	expect(root.assumed).toContain('the project’s files');

	const built = planned({ paths: ['README.md', 'dist/index.html'] });

	expect(built.start).toContain(' dist 8080');
	expect(built.assumed).toContain('the dist folder');
});

test('a project with nothing to start says so and names what was looked for', () => {
	const said = problem({ paths: ['data.csv', 'chart.png'] });

	expect(said).toContain('Nothing here can be started');
	expect(said).toContain('werker.preview.json');
	expect(said).toContain('index.html');
});

test('the static server command is valid shell and its Node server valid JavaScript', () => {
	const command = static_server_command('.', 8080);

	// `sh -n` reads the command without running it.
	execFileSync('sh', ['-n', '-c', command]);

	const script = /node -e '([^']+)'/.exec(command)?.[1] ?? '';

	expect(script).not.toBe('');
	execFileSync(process.execPath, ['--check', '-'], { input: script });
});

test('the start script tells the project where to listen', () => {
	expect(
		start_script(
			{
				source: 'file',
				install: null,
				start: 'node server.js',
				port: 4000,
				assumed: null,
			},
			'4000-abc.sbx.sandboxes-cloud.docker.com',
		),
	).toBe(
		'export HOST=0.0.0.0 PORT=4000 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=4000-abc.sbx.sandboxes-cloud.docker.com\nnode server.js\n',
	);
});

test('a host name with anything but letters, digits, dots and dashes is left out', () => {
	expect(
		start_script(
			{
				source: 'file',
				install: null,
				start: 'node server.js',
				port: 4000,
				assumed: null,
			},
			'evil.com;rm -rf /',
		),
	).toBe('export HOST=0.0.0.0 PORT=4000\nnode server.js\n');
});

test('waiting reads its last line, and anything else is a timeout', () => {
	expect(wait_outcome('ready\n')).toBe('ready');
	expect(wait_outcome('noise\nexited\n')).toBe('exited');
	expect(wait_outcome('timeout\n')).toBe('timeout');
	expect(wait_outcome('')).toBe('timeout');
});
