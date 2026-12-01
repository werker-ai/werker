/** Flags several commands take. */
export const json_flag = {
	json: {
		type: 'boolean',
		description: 'Print JSON',
	},
} as const;

export const follow_flags = {
	timeout: {
		type: 'string',
		description: 'Seconds to follow it for',
		default: '600',
	},
	quiet: {
		type: 'boolean',
		description: 'Do not print what it does as it goes',
	},
} as const;

export const file_flag = {
	file: {
		type: 'string',
		description: 'Read the text from a file, or - for stdin',
	},
} as const;
