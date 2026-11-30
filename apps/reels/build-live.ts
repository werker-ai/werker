/**
 * Builds the stage as static files, which the public site runs in an
 * iframe. Run it before the site is built or served.
 *
 *   pnpm reels:build
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

const built = spawnSync(
	'pnpm',
	[
		'exec',
		'vp',
		'build',
		'--base',
		'/reels/build/',
		'--outDir',
		// A folder called `build`: ignored by git and by the checks.
		here('../site/static/reels/build'),
		'--emptyOutDir',
	],
	{ cwd: here('.'), stdio: 'inherit' },
);

process.exit(built.status ?? 1);
