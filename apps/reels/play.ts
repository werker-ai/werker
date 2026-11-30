/**
 * Plays every reel to its end, in an iframe as on the site, and fails
 * if one stops, logs an error, or disturbs the page around it.
 *
 *   pnpm reels:build && pnpm reels:play
 */
import { chromium, type Browser } from 'playwright';
import { scenes, serve_stage } from './serve.ts';

const longest_ms = 60_000;
const stage = serve_stage(5243);

async function play(browser: Browser, scene: string) {
	const page = await browser.newPage();
	const problems: string[] = [];
	const ended = Promise.withResolvers<void>();

	page.on('pageerror', (error) => problems.push(String(error)));
	await page.exposeFunction('__reel_done', () => ended.resolve());
	await page.exposeFunction('__reel_failed', (message: string) => {
		problems.push(message);
		ended.resolve();
	});
	await page.route(`${stage.origin}/around`, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<button>Around</button><div style="height: 300px"></div>
				<iframe inert width="1280" height="720"
					src="${stage.address(scene, 'light')}"></iframe>
				<div style="height: 2000px"></div>`,
		}),
	);

	const late = setTimeout(() => {
		problems.push('It did not end.');
		ended.resolve();
	}, longest_ms);

	await page.goto(`${stage.origin}/around`);
	await page.locator('button').focus();
	await ended.promise;
	clearTimeout(late);

	const around = await page.evaluate(() => ({
		focused: document.activeElement?.tagName,
		scrolled: scrollY,
	}));

	if (around.focused !== 'BUTTON')
		problems.push(`It took focus (${around.focused}).`);

	if (around.scrolled) problems.push('It scrolled the page.');
	await page.close();

	return { scene, problems };
}

const browser = await chromium.launch();

const played = await Promise.all(
	scenes.map((scene) => play(browser, scene)),
);

await browser.close();

stage.close();

for (const { scene, problems } of played)
	console.log(scene, problems.length ? problems : 'played');

if (played.some(({ problems }) => problems.length))
	process.exitCode = 1;
