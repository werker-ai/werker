import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

const types = new Map([
	['.html', 'text/html'],
	['.js', 'text/javascript'],
	['.css', 'text/css'],
]);

/** Every scene but the smoke test, by name. */
export const scenes: readonly string[] = readdirSync(
	here('./src/scenes'),
).filter((name) => name !== 'smoke');

/** Serves the built stage as the site does (`pnpm reels:build`). */
export function serve_stage(port: number) {
	const site = here('../site/static');

	const server = createServer((request, response) => {
		const { pathname } = new URL(
			request.url ?? '/',
			'http://localhost',
		);

		try {
			const body = readFileSync(join(site, normalize(pathname)));
			response.writeHead(200, {
				'content-type':
					types.get(extname(pathname)) ?? 'application/octet-stream',
			});
			response.end(body);
		} catch {
			response.writeHead(404).end();
		}
	}).listen(port, '127.0.0.1');

	return {
		address: (scene: string, theme: 'light' | 'dark') =>
			`http://127.0.0.1:${port}/reels/build/index.html?scene=${scene}&theme=${theme}`,
		/** A page on the same origin, to put a stage in. */
		origin: `http://127.0.0.1:${port}`,
		close: () => server.close(),
	};
}
