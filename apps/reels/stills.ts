/**
 * Takes each reel's first frame, in both themes, for the public site
 * to show until the reel runs.
 *
 *   pnpm reels:build && pnpm reels:stills

 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { scenes, serve_stage } from './serve.ts';

const to = fileURLToPath(
	new URL('../site/src/lib/reels/', import.meta.url),
);

const stage = serve_stage(5241);

/** The screenshot as WebP, made by the browser. */
async function webp(page: Page, png: Buffer) {
	const encoded = await page.evaluate(async (source) => {
		const response = await fetch(`data:image/png;base64,${source}`);
		const image = await createImageBitmap(await response.blob());
		const canvas = new OffscreenCanvas(image.width, image.height);
		canvas.getContext('2d')?.drawImage(image, 0, 0);

		const blob = await canvas.convertToBlob({
			type: 'image/webp',
			quality: 0.8,
		});

		return [...new Uint8Array(await blob.arrayBuffer())];
	}, png.toString('base64'));

	return Buffer.from(encoded);
}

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
		writeFileSync(
			`${to}${scene}-${theme}.webp`,
			await webp(page, await page.screenshot()),
		);
		await page.close();
		console.log(scene, theme);
	}

await browser.close();

stage.close();
