import { WERKER_PROJECTS_DIR } from '$app/env/private';
import { resolve } from 'node:path';

/**
 * Where projects are kept on disk. The worker writes them; the web
 * app only reads. In development both use data/projects in the
 * repository, and the web app runs from apps/app.
 */
export const projects_dir =
	WERKER_PROJECTS_DIR ??
	resolve(process.cwd(), '../../data/projects');
