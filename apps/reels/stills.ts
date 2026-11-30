/**
 * Takes each reel's first frame, in both themes, for the public site
 * to show until the reel runs.
 *
 *   pnpm reels:build && pnpm reels:stills
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

const base = '/reels/build';
const site = here('../site/static');
const to = here('../site/src/lib/reels/');
const port = 5241;

const types = new Map([
	['.html', 'text/html'],
	['.js', 'text/javascript'],
	['.css', 'text/css'],
]);

// The built stage, as the site serves it.
const server = createServer((request, response) => {
	const { pathname } = new URL(
		request.url ?? '/',
		'http://localhost',
	);

	const path = normalize(pathname);

	try {
		const body = readFileSync(join(site, path));
		response.writeHead(200, {
			'content-type':
				types.get(extname(path)) ?? 'application/octet-stream',
		});
		response.end(body);
	} catch {
		response.writeHead(404).end();
	}
}).listen(port, '127.0.0.1');

const browser = await chromium.launch();

const scenes = readdirSync(here('./src/scenes')).filter(
	(name) => name !== 'smoke',
);

for (const scene of scenes)
	for (const theme of ['light', 'dark'] as const) {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 720 },
			deviceScaleFactor: 1.5,
			colorScheme: theme,
		});

		const ready = Promise.withResolvers<void>();

		// Never answered, so the script does not start.
		await page.exposeFunction('__reel_ready', () => {
			ready.resolve();

			return new Promise(() => {});
		});
		await page.exposeFunction('__reel_failed', (message: string) =>
			ready.reject(new Error(message)),
		);
		await page.goto(
			`http://127.0.0.1:${port}${base}/index.html?scene=${scene}&theme=${theme}`,
		);
		await ready.promise;
		await page.screenshot({
			path: `${to}${scene}-${theme}.jpg`,
			type: 'jpeg',
			quality: 82,
		});
		await page.close();
		console.log(scene, theme);
	}

await browser.close();

server.close();
