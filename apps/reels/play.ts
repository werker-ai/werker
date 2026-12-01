/**
 * Plays every reel to its end, in both shapes, in an iframe as on the
 * site, and fails if one stops, logs an error, asks to scroll past its
 * page's end, or disturbs the page around it.
 *
 *   pnpm reels:build && pnpm reels:play
 */
import { chromium, type Browser } from 'playwright';
import { scenes, serve_stage } from './serve.ts';
import { frames, shapes, type Shape } from './src/stage/camera.ts';

const longest_ms = 60_000;
const stage = serve_stage(5243);

/**
 * Chromium stops a scroll at the page's end by itself, which an iPhone
 * was seen not to do, so what is asked for is what counts.
 */
function watch_scrolls() {
	const own = Object.getOwnPropertyDescriptor(
		Element.prototype,
		'scrollTop',
	);

	const check = (el: Element, top = 0) => {
		const most = el.scrollHeight - el.clientHeight;

		// A fraction of a pixel is rounding.
		if (
			el === document.scrollingElement &&
			(top < -1 || top > most + 1)
		)
			setTimeout(() => {
				throw new Error(`Page scrolled to ${top} of ${most}.`);
			});
	};

	Object.defineProperty(Element.prototype, 'scrollTop', {
		...own,
		set(this: Element, top: number) {
			check(this, top);
			own?.set?.call(this, top);
		},
	});

	// Both names: the stage's own `scrollTo` ends in `scroll`.
	const scroll = function (this: Element, to: ScrollToOptions) {
		if (to.top !== undefined) this.scrollTop = to.top;

		if (to.left !== undefined) this.scrollLeft = to.left;
	};

	Object.assign(Element.prototype, { scroll, scrollTo: scroll });
}

async function play(browser: Browser, scene: string, shape: Shape) {
	const page = await browser.newPage();
	const problems: string[] = [];
	const ended = Promise.withResolvers<void>();

	await page.addInitScript(watch_scrolls);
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
				<iframe inert width="${frames[shape].width}"
					height="${frames[shape].height}"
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

	return { scene, shape, problems };
}

const browser = await chromium.launch();

const played = await Promise.all(
	scenes.flatMap((scene) =>
		shapes.map((shape) => play(browser, scene, shape)),
	),
);

await browser.close();

stage.close();

for (const { scene, shape, problems } of played)
	console.log(scene, shape, problems.length ? problems : 'played');

if (played.some(({ problems }) => problems.length))
	process.exitCode = 1;
