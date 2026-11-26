import {
	add_sandbox_image as db_add_sandbox_image,
	remove_sandbox_image as db_remove_sandbox_image,
	update_instance_settings as db_update_instance_settings,
	list_sandbox_images,
	type Db,
} from '@werkerai/db';
import { image_reference_problem } from '@werkerai/rules';

/**
 * The images a sandbox can start from, the default first, each with
 * what a worker's probe found installed where sandboxes run now.
 */
export function get_sandbox_images(db: Db) {
	return list_sandbox_images(db);
}

/** A listed image by its reference; throws a TypeError when it is not listed. */
async function listed_image(db: Db, image: string) {
	const listed = (await list_sandbox_images(db)).find(
		(item) => item.image === image.trim(),
	);

	if (!listed) throw new TypeError(`${image.trim()} is not listed.`);

	return listed;
}

/**
 * Lists an image for sandboxes to start from; a worker then starts
 * one from it to see what it has. The caller has checked that the
 * user is an instance admin. Throws a TypeError for a reference that
 * is not one.
 */
export async function add_sandbox_image(db: Db, image: string) {
	const problem = image_reference_problem(image);

	if (problem) throw new TypeError(problem);

	await db_add_sandbox_image(db, image.trim());
}

/** Asks workers to probe a listed image again, for example after its tag was rebuilt. */
export async function probe_sandbox_image(db: Db, image: string) {
	const listed = await listed_image(db, image);

	await db_add_sandbox_image(db, listed.image);
}

/**
 * Takes an image off the list. Work that picked it starts from the
 * default afterwards. Throws a TypeError for the default image or
 * one that is not listed.
 */
export async function remove_sandbox_image(db: Db, image: string) {
	const listed = await listed_image(db, image);

	if (listed.is_default)
		throw new TypeError(
			'The default image cannot be removed. Make another image the default first.',
		);

	await db_remove_sandbox_image(db, listed.image);
}

/**
 * Makes a listed image the one a sandbox starts from when its plan
 * picks none. Throws a TypeError for one that is not listed.
 */
export async function set_default_sandbox_image(
	db: Db,
	image: string,
) {
	const listed = await listed_image(db, image);

	await db_update_instance_settings(db, {
		sandbox_image: listed.image,
	});
}
