import { list_sandbox_images, run_sandbox_image } from '@werkerai/db';
import { image_note, run_image } from '@werkerai/rules';
import type { RunScope } from '../run/scope.ts';

/** The image a run's sandbox starts from, and what its agents are told of it. */
export type RunImage = {
	image: string;
	/** What a probe found in it, as a step's agent is told; null when not known. */
	note: string | null;
};

/**
 * Reads which image the run's sandbox starts from: the one its plan
 * picked (its own plan, its saved workflow's or agent's, or its
 * factory member's) while that is still listed, else the default.
 * Read when it is needed, not when the run starts: a run that creates
 * work from a description has no plan until its generator saved one.
 * A pick that is no longer listed is replaced by the default, and the
 * run's log says so once.
 */
export function run_image_reader(
	scope: RunScope,
	default_image: string,
): () => Promise<RunImage> {
	const { db, workspace_id, run_id } = scope;
	let told = false;

	return async () => {
		const picked = await run_sandbox_image(db, workspace_id, run_id);

		const listed = await list_sandbox_images(db);

		const { image, replaced } = run_image(
			picked,
			listed,
			default_image,
		);

		if (replaced && !told) {
			told = true;
			scope.events.record(
				'status',
				`sandbox image ${replaced} is no longer listed; the sandbox starts from ${image}`,
			);
		}

		return { image, note: image_note(image, listed) };
	};
}
