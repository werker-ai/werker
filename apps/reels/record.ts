/**
 * Plays a scene frame by frame and writes an MP4.
 *
 *   pnpm --filter @werkerai/reels record <scene> [--theme=dark]
 *
 * The reels dev server must be running. The page's clock is faked, so
 * the result does not depend on how fast this machine draws.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { colour_filter, colour_flags } from './colour.ts';
import type { Input } from './src/stage/types.ts';

const name = process.argv[2] ?? 'smoke';

const option = (key: string, otherwise: string) =>
	process.argv
		.find((arg) => arg.startsWith(`--${key}=`))
		?.split('=')[1] ?? otherwise;

const theme = option('theme', 'light');
const port = option('port', '5240');
const max_seconds = Number(option('max', '120'));
const fps = 30;

const out_dir = fileURLToPath(
	new URL(`./${option('out', 'out')}/`, import.meta.url),
);

mkdirSync(out_dir, { recursive: true });

const file = `${out_dir}${name}${theme === 'dark' ? '-dark' : ''}.mp4`;

const browser = await chromium.launch();

const page = await browser.newPage({
	viewport: { width: 1280, height: 720 },
	colorScheme: theme === 'dark' ? 'dark' : 'light',
});

const problems: string[] = [];

page.on('console', (message) => {
	if (['error', 'warning'].includes(message.type()))
		problems.push(message.text());
});

page.on('pageerror', (error) => problems.push(String(error)));

process.on('exit', () => {
	for (const problem of new Set(problems))
		console.log('page:', problem);
});

let ready = false;
let done = false;
let failed = '';

await page.exposeFunction('__reel_ready', () => {
	ready = true;
});

await page.exposeFunction('__reel_done', () => {
	done = true;
});

await page.exposeFunction('__reel_failed', (message: string) => {
	failed = message;
});

await page.exposeFunction('__reel_input', async (input: Input) => {
	if (input.type === 'move') await page.mouse.move(input.x, input.y);

	if (input.type === 'down') await page.mouse.down();

	if (input.type === 'up') await page.mouse.up();

	if (input.type === 'key') {
		if (input.key.length === 1)
			await page.keyboard.insertText(input.key);
		else await page.keyboard.press(input.key);
	}
});

// Warm Vite's module cache on the real clock first.
await page.goto(
	`http://localhost:${port}/?scene=${name}&theme=${theme}`,
);

await page.waitForFunction(() => '__reel' in window, undefined, {
	timeout: 60_000,
});

await page.waitForTimeout(500);

ready = done = false;

failed = '';

problems.length = 0;

await page.clock.install({ time: new Date('2026-11-30T09:00:00Z') });

// Paused: time passes only in step().
await page.clock.pauseAt(new Date('2026-11-30T09:00:01Z'));

await page.goto(
	`http://localhost:${port}/?scene=${name}&theme=${theme}`,
);

await page.waitForFunction(() => '__reel' in window, undefined, {
	timeout: 60_000,
	polling: 100,
});

const cdp = await page.context().newCDPSession(page);

// CSS and Web Animations do not follow the faked clock: step them.
const step = async (ms: number) => {
	await page.clock.runFor(ms);
	await page.evaluate((ms) => {
		for (const animation of document.getAnimations()) {
			if (animation.playState === 'finished') continue;
			animation.pause();
			const at = Number(animation.currentTime ?? 0) + ms;

			const end = Number(
				animation.effect?.getComputedTiming().endTime ?? 0,
			);

			if (Number.isFinite(end) && at >= end) animation.finish();
			else animation.currentTime = at;
		}
	}, ms);
};

for (let i = 0; i < 100 && !ready && !failed; i++) await step(33);

const ffmpeg = spawn(
	'ffmpeg',
	[
		'-y',
		'-loglevel',
		'error',
		'-f',
		'image2pipe',
		'-framerate',
		String(fps),
		'-c:v',
		'mjpeg',
		'-i',
		'-',
		'-vf',
		colour_filter('1920:1080'),
		'-c:v',
		'libx264',
		'-crf',
		'18',
		'-preset',
		'medium',
		...colour_flags,
		'-movflags',
		'+faststart',
		file,
	],
	{ stdio: ['pipe', 'inherit', 'inherit'] },
);

let frames = 0;
let tail = 20;

while (frames < max_seconds * fps && !failed && tail > 0) {
	if (done) tail--;
	await step(frames % 3 === 0 ? 34 : 33);

	const camera = await page.evaluate(() => window.__reel?.camera);

	if (!camera) throw new Error('The stage went away.');

	const width = 1280 / camera.zoom;
	const height = 720 / camera.zoom;

	const clamp = (v: number, max: number) =>
		Math.max(0, Math.min(max, v));

	const { data } = await cdp.send('Page.captureScreenshot', {
		format: 'jpeg',
		quality: 95,
		clip: {
			x: clamp(camera.x - width / 2, 1280 - width),
			y: clamp(camera.y - height / 2, 720 - height),
			width,
			height,
			scale: 1920 / width,
		},
	});

	if (!ffmpeg.stdin.write(Buffer.from(data, 'base64')))
		await new Promise((drained) =>
			ffmpeg.stdin.once('drain', drained),
		);
	frames++;
}

ffmpeg.stdin.end();

await new Promise((closed) => ffmpeg.on('close', closed));

await browser.close();

if (failed) {
	console.error(failed);
	process.exitCode = 1;
}

if (!done && !failed) {
	console.error(
		`Stopped at ${max_seconds}s: the script did not end.`,
	);
	process.exitCode = 1;
}

console.log(`${file} ${(frames / fps).toFixed(1)}s`);
