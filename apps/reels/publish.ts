/**
 * Compresses the recorded reels into the public site, with a still of
 * each for before it plays.
 *
 *   pnpm reels:publish [<scene> ...]
 *
 * Without names it publishes every reel in `out/` but the smoke test.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { colour_filter, colour_flags } from './colour.ts';

const here = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

const from = here('./out/');
const to = here('../site/src/lib/reels/');
const names = process.argv.slice(2);

const ffmpeg = (args: readonly string[]) =>
	execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

const recorded = readdirSync(from)
	.filter(
		(file) => file.endsWith('.mp4') && !file.startsWith('smoke'),
	)
	.map((file) => file.replace(/\.mp4$/, ''));

mkdirSync(to, { recursive: true });

for (const reel of recorded) {
	const scene = reel.replace(/-dark$/, '');

	if (names.length && !names.includes(scene)) continue;

	const source = `${from}${reel}.mp4`;
	const target = `${to}${reel === scene ? `${scene}-light` : reel}`;

	ffmpeg([
		'-i',
		source,
		'-an',
		'-vf',
		colour_filter('1600:-2'),
		'-c:v',
		'libx264',
		'-crf',
		'27',
		'-preset',
		'slow',
		...colour_flags,
		'-movflags',
		'+faststart',
		`${target}.mp4`,
	]);

	// The last frame: each reel ends on what it was about.
	ffmpeg([
		'-sseof',
		'-0.5',
		'-i',
		source,
		'-frames:v',
		'1',
		'-vf',
		'scale=1280:-2',
		'-q:v',
		'5',
		`${target}.jpg`,
	]);

	console.log(reel);
}
