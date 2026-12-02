import { get_instance } from '#lib/remote/admin.remote.js';
import { audit, instance_entity } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { checked, instance_admin } from '#lib/server/auth/guards.js';
import { command, query } from '$app/server';
import {
	add_sandbox_image as core_add_sandbox_image,
	probe_sandbox_image as core_probe_sandbox_image,
	remove_sandbox_image as core_remove_sandbox_image,
	set_default_sandbox_image as core_set_default_sandbox_image,
	get_sandbox_images as read_sandbox_images,
} from '@werkerai/core';
import { image_reference_limit } from '@werkerai/rules';
import * as v from 'valibot';

const image = v.pipe(v.string(), v.maxLength(image_reference_limit));

/** What changed about the instance's sandbox images, for the audit log. */
function images_changed(message: string, reference: string) {
	return audit(null, {
		action: 'instance.settings_changed',
		message,
		entities: [instance_entity],
		data: { sandbox_image: reference.trim() },
	});
}

/**
 * The images a sandbox can start from, the default first, each with
 * what a worker's probe found installed. Instance admins only.
 */
export const get_sandbox_images = query(() => {
	instance_admin();

	return read_sandbox_images(db);
});

/** Lists an image; a worker then starts a sandbox from it to see what it has. */
export const add_sandbox_image = command(image, async (reference) => {
	instance_admin();
	await checked(() => core_add_sandbox_image(db, reference));
	await images_changed('Listed a sandbox image.', reference);
	void get_sandbox_images().refresh();
});

/** Asks workers to probe a listed image again. */
export const probe_sandbox_image = command(
	image,
	async (reference) => {
		instance_admin();
		await checked(() => core_probe_sandbox_image(db, reference));
		void get_sandbox_images().refresh();
	},
);

/** Takes an image off the list; never the default. */
export const remove_sandbox_image = command(
	image,
	async (reference) => {
		instance_admin();
		await checked(() => core_remove_sandbox_image(db, reference));
		await images_changed('Removed a sandbox image.', reference);
		void get_sandbox_images().refresh();
	},
);

/** Makes a listed image the one a sandbox starts from when its plan picks none. */
export const set_default_sandbox_image = command(
	image,
	async (reference) => {
		instance_admin();
		await checked(() =>
			core_set_default_sandbox_image(db, reference),
		);
		await images_changed(
			'Changed the default sandbox image.',
			reference,
		);
		void get_sandbox_images().refresh();
		void get_instance().refresh();
	},
);
