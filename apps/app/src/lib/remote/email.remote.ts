import { email_copy } from '#lib/messaging.js';
import { audit, instance_entity } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { checked, instance_admin } from '#lib/server/auth/guards.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { command, query } from '$app/server';
import {
	get_email_settings as core_get_email_settings,
	remove_email_settings as core_remove_email_settings,
	save_email_settings as core_save_email_settings,
	send_test_email as core_send_test_email,
	read_seal_key,
} from '@werkerai/core';
import { email_securities } from '@werkerai/domain';
import { email_address_length } from '@werkerai/rules';
import * as v from 'valibot';

const text = v.pipe(v.string(), v.maxLength(320));

const address = v.pipe(v.string(), v.maxLength(email_address_length));

/** The instance's email settings, without the password; null while off. */
export const get_email_settings = query(() => {
	instance_admin();

	return core_get_email_settings(db);
});

/** Saves the email settings. An empty password keeps the stored one. */
export const save_email_settings = command(
	v.object({
		host: text,
		port: v.number(),
		security: v.picklist(email_securities),
		username: text,
		password: v.pipe(v.string(), v.maxLength(1024)),
		from_name: text,
		from_address: address,
	}),
	async ({ password, ...settings }) => {
		instance_admin();
		await checked(() =>
			core_save_email_settings(
				db,
				settings,
				password,
				// Seals only: the web app cannot open a stored credential.
				read_seal_key(WERKER_SEAL_PUBLIC_KEY, WERKER_SECRET_KEY),
			),
		);
		// Where email is sent from: never the password.
		await audit(null, {
			action: 'instance.email_saved',
			message: 'Saved the email settings.',
			entities: [instance_entity],
			data: {
				host: settings.host,
				from_address: settings.from_address,
				password_changed: !!password.trim(),
			},
		});
		void get_email_settings().refresh();
	},
);

/** Turns email off and forgets the password. */
export const remove_email_settings = command(async () => {
	instance_admin();
	await core_remove_email_settings(db);
	await audit(null, {
		action: 'instance.email_removed',
		message: 'Removed the email settings.',
		entities: [instance_entity],
	});
	void get_email_settings().refresh();
});

/** Sends a test email with the saved settings and waits for it. */
export const send_test_email = command(address, async (to) => {
	instance_admin();
	await checked(() =>
		core_send_test_email(db, to, email_copy.test_email),
	);
});
