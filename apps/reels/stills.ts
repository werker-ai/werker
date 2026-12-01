/**
 * Takes each reel's first frame, in both themes and shapes, for the public site
 * to show until the reel runs.
 *
 *   pnpm reels:build && pnpm reels:stills
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { scenes, serve_stage } from './serve.ts';
import { frames, shapes } from './src/stage/camera.ts';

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

const themes = ['light', 'dark'] as const;

const stills = scenes.flatMap((scene) =>
	shapes.flatMap((shape) =>
		themes.map((theme) => ({ scene, shape, theme })),
	),
);

for (const { scene, shape, theme } of stills) {
	const page = await browser.newPage({
		viewport: frames[shape],
		// A phone's screen is denser.
		deviceScaleFactor: shape === 'tall' ? 2 : 1.5,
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
		`${to}${scene}-${shape}-${theme}.webp`,
		await webp(page, await page.screenshot()),
	);
	await page.close();
	console.log(scene, shape, theme);
}

await browser.close();

stage.close();
