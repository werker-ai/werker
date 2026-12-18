export const sandboxes_copy = {
	tab: 'Sandboxes',
	description:
		'Every run gets its own sandbox: a container where its agents run commands and keep files. These settings apply to the whole instance, every workspace included.',
	instance_only: 'Instance admins only',
	host: 'Sandbox host',
	host_description:
		'A Docker host with gVisor where sandboxes run. Leave empty for no sandboxes: runs then have no shell and keep no files.',
	host_placeholder: 'ssh://user@host',
	where: 'Where sandboxes run',
	where_description:
		'Pick one provider. With none set up, runs have no shell and keep no files.',
	adapter: 'Sandboxes run on',
	providers: {
		'docker-gvisor': {
			name: 'Your Docker host',
			company: 'Docker',
			place: 'Your server',
			summary:
				'Containers under gVisor on a host you run. The only choice where sandboxes can use saved keys.',
		},
		e2b: {
			name: 'E2B',
			company: 'E2B',
			place: 'Hosted',
			summary: 'Run code in prebuilt templates on your E2B account.',
		},
		daytona: {
			name: 'Daytona',
			company: 'Daytona',
			place: 'Hosted',
			summary:
				'Sandboxes on Daytona’s cloud, charged to your Daytona account by the second.',
		},
		'docker-cloud': {
			name: 'Docker Cloud Sandboxes',
			company: 'Docker',
			place: 'Hosted',
			summary:
				'MicroVMs on Docker’s cloud, charged to your Docker account by the second.',
		},
	},
	hosted_on: (provider: string) => `Run sandboxes on ${provider}`,
	hosted_on_hint: (company: string) =>
		`Off: runs have no shell and keep no files. On: ${company} charges your ${company} account for the sandboxes.`,
	key_hint:
		'Stored encrypted. Only workers can read it; it is never shown again.',
	key_saved: 'A key is saved. Enter a new one to replace it.',
	key_missing: 'No key is saved yet: sandboxes cannot start.',
	key_save: 'Save key',
	key_remove: 'Remove key',
	key_after_provider:
		'Save the change of provider before adding its key. Each provider keeps its own key: switching back uses the one saved for it.',
	e2b_key: 'E2B API key',
	daytona_key: 'Daytona API key',
	docker_id: 'Docker ID',
	docker_id_placeholder: 'your-docker-id',
	docker_token: 'Personal access token',
	docker_token_hint:
		'Create the token in your Docker account settings with “Allow Cloud Sandboxes access” ticked.',
	status_off: 'Off',
	status_checking: 'Checking…',
	status_checking_hint: 'Workers check within 30 seconds.',
	status_ok: 'Connected',
	status_failed: 'Check failed',
	notes: {
		'docker-gvisor': [
			'CPUs are a ceiling, not a reservation: sandboxes are idle while the model thinks, so they share CPUs well.',
			'Memory is what limits how many sandboxes fit.',
		],
		e2b: [
			'Map each image and size to a published template in WERKER_E2B_TEMPLATES on the worker.',
			'The template sets CPU and memory. The process limit is not applied.',
		],
		daytona: [
			'CPUs and memory round up to whole CPUs and whole GB.',
			'The process limit is not applied.',
			'Sandboxes cannot use saved keys.',
			'The first sandbox from a new image takes longer while Daytona pulls it.',
		],
		'docker-cloud': [
			'Docker sells these five sizes only.',
			'Docker stops a sandbox 24 hours after it starts. Its files stay, and it starts again on the next command.',
			'Sandboxes cannot use saved keys.',
			'One command returns at most 3 MB each of output and errors.',
		],
	},
	size: 'Size',
	each_description_docker: 'The size every sandbox gets.',
	size_label: (name: string, cpus: number, memory_gb: number) =>
		`${name} · ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} · ${memory_gb} GB`,
	docker_at_once:
		'A Docker account runs 10 sandboxes at once unless Docker has raised its limit.',
	network_descriptions: {
		'docker-gvisor':
			'Sandboxes never get keys: the gateway adds them on the way out.',
		e2b: 'E2B applies the allowed sites. Sandboxes receive no saved keys.',
		daytona:
			'Daytona enforces the allowed sites itself. Its lower account tiers have their own limits.',
		'docker-cloud':
			'Docker enforces the allowed sites itself, on top of the Docker account’s own network policy.',
	},
	host_size: (cpus: number, memory_gb: string) =>
		`${cpus} CPUs · ${memory_gb} GB memory`,
	checked: (when: string) => `checked ${when}`,
	each: 'Each sandbox',
	each_description:
		'Limits for one sandbox. Empty means no limit: one sandbox can use the whole host.',
	cpus: 'CPUs',
	memory: 'Memory (MB)',
	processes: 'Processes',
	images: 'Images',
	images_description:
		'The images a sandbox can start from. A worker starts a sandbox from each one and records what is installed. Planning is shown that, picks the image that fits the work, and the agents are told what their image has. Changes here are saved at once.',
	image_default: 'Default',
	image_probing: 'Probing…',
	image_probing_hint:
		'A worker is starting a sandbox from it to see what is installed.',
	image_failed: 'Probe failed',
	image_off:
		'Not probed: set up where sandboxes run first, with its key. Until then what it has is not known.',
	image_make_default: 'Make default',
	image_probe: 'Probe again',
	image_remove: 'Remove',
	image_add: 'Add image',
	image_add_label: 'Image to add',
	image_placeholder: 'python:3.13-slim',
	image_add_hint:
		'A public image reference. The default is what a sandbox starts from when the plan picks none. Probe again after an image’s tag is rebuilt. Removing an image moves work that picked it to the default.',
	at_once: 'How many at once',
	at_once_description:
		'Caps that keep the host from being overloaded and one workspace from taking every slot.',
	max_sandboxes: 'Sandboxes at once',
	fits: (count: number) =>
		`About ${count} fit: the host's memory divided by memory per sandbox.`,
	fits_unknown:
		'Set memory per sandbox to see how many fit on the host.',
	runs_per_worker: 'Runs per worker',
	runs_per_worker_hint: 'Each worker process runs this many at once.',
	runs_per_workspace: 'Runs per workspace',
	runs_per_workspace_hint: 'Empty for no cap.',
	stop_waiting: 'Stop sandboxes of runs waiting for input',
	stop_waiting_hint:
		'Frees their CPU and memory. Files stay, and the sandbox starts again when the run continues. Off: waiting sandboxes keep running and count towards the limit.',
	attachments: 'Attached files',
	attachments_description:
		'Files people send with a request, on New or from the CLI. Each run puts them in /work/attachments in its sandbox, and they are saved with its project.',
	attachment_count: 'Files per request',
	attachment_file_mb: 'Largest file, in MB',
	attachment_most: (most: number) => `At most ${most}.`,
	network: 'Network',
	network_open: 'Open',
	daytona_network_limits: 'Daytona’s network limits',
	network_open_hints: {
		'docker-gvisor': '',
		daytona: 'Sandboxes reach every site.',
		e2b: 'Sandboxes reach every site.',
		'docker-cloud':
			'Sandboxes reach every site the Docker account’s network policy allows: all of them, unless you changed it.',
	},
	network_none: 'No network',
	network_gateway: 'Only the allowed sites',
	allowed: 'Allowed sites',
	allowed_hint:
		'One per line, such as api.github.com, or .example.com for every subdomain.',
	no_limit: 'No limit',
	save: 'Save',
	saving: 'Saving…',
	discard: 'Discard changes',
	unsaved: 'Unsaved changes',
} as const;
