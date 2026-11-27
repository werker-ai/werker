import type { PreviewStatus, PreviewSupport } from '@werkerai/domain';

/** Starting a project's version in a sandbox to see it running. */
export const preview_copy = {
	title: 'See it running',
	description:
		'Starts this version in a sandbox of its own and gives you a link to it. The site runs in the sandbox, not on Werker.',
	start: 'Run it',
	start_again: 'Run it again',
	starting: 'Asking for a sandbox…',
	stop: 'Stop',
	stopping: 'Stopping…',
	open: 'Open the running site',
	opens_in_new_tab:
		'Opens in a new tab, at the sandbox provider’s address.',
	stage: {
		queued: 'Waiting for a worker',
		sandbox: 'Starting a sandbox',
		installing: 'Installing',
		starting: 'Starting the project',
	},
	ended: {
		stopped: 'Stopped. Its sandbox was deleted.',
		expired: 'Its time ran out, and its sandbox was deleted.',
	},
	failed: 'It could not be started.',
	output: 'The last lines it printed',
	unavailable: {
		no_sandboxes:
			'This instance has no sandboxes, so a project cannot be started. An instance admin sets them up under Sandboxes in Admin.',
		adapter:
			'Sandboxes on this instance run on a Docker host, which has no address a running project can be opened at. A hosted sandbox provider has one.',
	} satisfies Record<
		Extract<PreviewSupport, { available: false }>['reason'],
		string
	>,
	not_allowed:
		'Your role cannot start runs, so it cannot start a project.',
	unsafe_address:
		'The sandbox gave an address that cannot be opened safely, so no link is shown.',
	untrusted:
		'What it shows was written by an agent. Do not enter passwords or keys there.',
	stops_at: (time: string) =>
		`Stops by itself at ${time}, and its sandbox is deleted.`,
	how: (start: string, port: number) =>
		`From werker.preview.json: “${start}” on port ${port}.`,
	request_failed: 'The request did not go through. Try again.',
} as const;

/** The stage a preview that is being started is at, in words. */
export const preview_stage = (status: PreviewStatus) =>
	status === 'queued' ||
	status === 'sandbox' ||
	status === 'installing' ||
	status === 'starting'
		? preview_copy.stage[status]
		: null;
