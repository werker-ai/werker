/**
 * A preview: a project's version started in a sandbox of its own, so
 * a person can open what was built. The site runs in the sandbox and
 * is served from the sandbox provider's address, never from Werker.
 * See apps/site/src/content/docs/engineering/projects.md.
 */

/**
 * The file at a project's root that says how to start it. Not in
 * `.werker/`, which is never saved.
 */
export const preview_file = 'werker.preview.json';

/** A preview's sandbox is stopped and deleted this long after it is running. */
export const preview_lifetime_ms = 30 * 60_000;

/** A worker that has not reported on a preview it is starting for this long is taken as lost. */
export const preview_stale_ms = 90_000;

/**
 * Where a preview is: waiting for a worker (`queued`), then a worker
 * starting a sandbox with the project in it (`sandbox`), installing
 * (`installing`) and starting the project (`starting`), then
 * `running` with its address. It ends `stopped` (a person stopped
 * it), `expired` (its time ran out) or `failed`.
 */
export const preview_statuses = [
	'queued',
	'sandbox',
	'installing',
	'starting',
	'running',
	'stopped',
	'expired',
	'failed',
] as const;

export type PreviewStatus = (typeof preview_statuses)[number];

/** The statuses of a preview that has, or is getting, a sandbox. */
export const live_preview_statuses = [
	'queued',
	'sandbox',
	'installing',
	'starting',
	'running',
] as const satisfies readonly PreviewStatus[];

export const preview_is_live = (status: PreviewStatus) =>
	live_preview_statuses.some((live) => live === status);

/** Where the way to start a project came from. */
export type PreviewPlanSource =
	| 'file'
	| 'package_json'
	| 'static'
	| 'python';

/** How a project is started in its preview sandbox. */
export type PreviewPlan = {
	source: PreviewPlanSource;
	/** Run once in /work before starting; null when nothing is installed. */
	install: string | null;
	/** Run in /work; it must keep running and listen on `port`. */
	start: string;
	port: number;
	/**
	 * What was assumed because the project has no preview file, as a
	 * sentence for the person; null when the file said it.
	 */
	assumed: string | null;
};

/** One preview of one version of a project, as the web app shows it. */
export type ProjectPreview = {
	id: string;
	project_id: string;
	commit_id: string;
	status: PreviewStatus;
	/** A person asked for it to be stopped, and it has not ended yet. */
	stopping: boolean;
	/** How it is started; null until a worker has read the project. */
	plan: PreviewPlan | null;
	/** The running site's address at the sandbox provider. */
	url: string | null;
	/** Why it failed, as a sentence. */
	error: string | null;
	/** The last lines the install or the project printed, on a failure. */
	output: string | null;
	created_at: string;
	/** When its sandbox is stopped and deleted. */
	expires_at: string;
};

/** Whether previews can be started on this instance, and why not. */
export type PreviewSupport =
	| { available: true }
	| { available: false; reason: 'no_sandboxes' | 'adapter' };

/** What the web app shows of previewing one version of a project. */
export type ProjectPreviewView = {
	support: PreviewSupport;
	/**
	 * The newest preview of the version, whatever became of it; null
	 * when it was never previewed.
	 */
	preview: ProjectPreview | null;
};

/**
 * A preview's address as a link the web app may show: an http(s)
 * address on another origin than Werker's own, so the browser sends
 * it none of Werker's cookies. Null for anything else.
 */
export function preview_link(
	url: string | null,
	own_origin: string,
): string | null {
	if (!url || !URL.canParse(url)) return null;

	const parsed = new URL(url);

	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
		return null;

	if (parsed.origin === own_origin) return null;

	return parsed.href;
}
