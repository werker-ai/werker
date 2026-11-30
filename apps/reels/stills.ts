/**
 * Takes each reel's first frame, in both themes, for the public site
 * to show until the reel runs.
 *
 *   pnpm reels:build && pnpm reels:stills
 */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { scenes, serve_stage } from './serve.ts';

const to = fileURLToPath(
	new URL('../site/src/lib/reels/', import.meta.url),
);

const stage = serve_stage(5241);
const browser = await chromium.launch();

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
		await page.goto(stage.address(scene, theme));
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

stage.close();
