import type { ApiIdentity } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { Client, connect } from '../client.ts';
import { remove_config, save_config, werker_url } from '../config.ts';
import { usage } from '../failure.ts';
import { read_stdin } from '../input.ts';
import { guarded, print } from '../output.ts';
import { json_flag } from './shared.ts';

const access = (identity: ApiIdentity) =>
	[
		identity.can_write ? 'read and write' : 'read only',
		...(identity.can_answer ? ['can answer'] : []),
	].join(', ');

const identity_lines = (identity: ApiIdentity) => [
	`${identity.email}, ${identity.role} in ${identity.workspace_name}`,
	`Key: ${access(identity)}`,
];

export const login = defineCommand({
	meta: {
		name: 'login',
		description:
			'Save a Werker’s address and an API key, read from stdin',
	},
	args: {
		url: {
			type: 'string',
			description: 'The address, such as https://app.werker.cloud',
			required: true,
		},
	},
	run: ({ args }) =>
		guarded(async () => {
			const url = werker_url(args.url);

			const key = (
				await read_stdin(
					'the API key (for example: werker login --url … < key.txt)',
				)
			).trim();

			if (!key) throw usage('There was no key on stdin.');

			// Saved only once it is known to work.
			const identity = await new Client({
				url,
				key,
			}).get<ApiIdentity>('');

			const path = save_config({ url, key });

			print(identity, false, () => [
				...identity_lines(identity),
				`Saved in ${path}`,
			]);
		}),
});

export const logout = defineCommand({
	meta: {
		name: 'logout',
		description:
			'Forget the saved key. Revoke it in Werker to stop it working.',
	},
	run: () =>
		guarded(async () => {
			console.log(
				remove_config() ? 'Forgotten.' : 'There was no saved key.',
			);
		}),
});

export const whoami = defineCommand({
	meta: {
		name: 'whoami',
		description: 'Who the key acts as, and what it may do',
	},
	args: json_flag,
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().get<ApiIdentity>(''),
				args.json,
				identity_lines,
			);
		}),
});
