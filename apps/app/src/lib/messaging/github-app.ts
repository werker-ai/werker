export const github_app_copy = {
	/** The App's name on GitHub; GitHub keeps the first 34 characters. */
	app_name: (workspace: string) => `Werker (${workspace})`,
	/** Shown on GitHub, so whoever finds the App later knows what it is. */
	app_description: (host: string, date: string) =>
		`Lets Werker (self-hosted, ${host}) clone and read the repositories you select, for agents running in its sandboxes. Created from Werker Admin → Connections on ${date}. Uninstall it on GitHub to cut off its access.`,
	steps: [
		'GitHub asks you to confirm the App’s name. It must be unique on GitHub, so change it if GitHub says it is taken.',
		'GitHub hands Werker the App’s private key. Werker encrypts it at once; only the worker can open it.',
		'GitHub’s install screen opens. Choose the repositories that runs in this workspace may use, including runs started by other members.',
	],
	permissions:
		'The App can read repository metadata, checks and commit statuses, and read and write contents and pull requests in the repositories you choose.',
	continue: 'Continue to GitHub',
	manage: 'Choose repositories on GitHub',
	manage_hint:
		'Add or remove repositories for this workspace on GitHub. Werker checks the App again when GitHub sends you back.',
	state_mismatch:
		'This GitHub reply does not match the App Werker asked for. Start again from Connections.',
	missing_code:
		'GitHub did not send a code. Start again from Connections.',
	connected: (name: string) => `Created the GitHub App ${name}.`,
} as const;
