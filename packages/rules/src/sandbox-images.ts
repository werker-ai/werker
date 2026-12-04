import type { SandboxImage } from '@werkerai/domain';

/** A listed image as a planner or a run sees it. */
export type OfferedImage = Pick<
	SandboxImage,
	'image' | 'is_default' | 'contents'
>;

/** An image reference: a registry path with an optional tag or digest. */
const reference_pattern =
	/^[a-z0-9]+([._/:-][a-z0-9]+)*(@sha256:[a-f0-9]{64})?$/i;

/** The longest image reference kept. */
export const image_reference_limit = 255;

/**
 * Why `reference` cannot be listed as an image, as a sentence; null
 * when it can.
 */
export function image_reference_problem(reference: string) {
	const image = reference.trim();

	if (!image) return 'An image is required.';

	if (image.length > image_reference_limit)
		return `An image reference is at most ${image_reference_limit} characters.`;

	if (!reference_pattern.test(image))
		return `${image} is not an image reference (such as python:3.13-slim).`;

	return null;
}

/**
 * The images a plan may pick: the default, and each other one a probe
 * has started and read where sandboxes run now. An image that was
 * never started there is left out: picking it could only fail.
 */
export function offered_images(
	images: readonly SandboxImage[],
): OfferedImage[] {
	return images.flatMap(({ image, is_default, contents }) =>
		is_default || contents !== null
			? [{ image, is_default, contents }]
			: [],
	);
}

const found = (image: OfferedImage) =>
	image.contents ?? 'not probed yet, so what it has is not known';

/**
 * What the generator is told about the images, after the line that
 * says steps have a shell; empty when there are none to tell about.
 * `field` is where its tool takes the pick.
 */
export function images_brief(
	offered: readonly OfferedImage[],
	field = 'sandbox_image in define_workflow',
) {
	if (!offered.length) return '';

	const lines = offered.map(
		(image) =>
			`  - ${image.image}${image.is_default ? ' (the default)' : ''}: ${found(image)}`,
	);

	const choose =
		offered.length > 1
			? `Set ${field} to the image that already has what the work needs, exactly as written here; leave it out for the default. Prefer an image that has a tool over installing the tool in a step.`
			: 'Every sandbox starts from it.';

	return `  The sandbox starts from one image, which decides what is installed. A sandbox was started from each image to see what it has:\n${lines.join('\n')}\n  ${choose} Plan the work for what the image has: name the language and tools to use in the instructions you write, and never rely on something listed as not installed.`;
}

/** The image a plan picked; null for the default. */
export type PickedImage = {
	image: string | null;
	/** A sentence the generator can fix, when it named one not offered. */
	problem?: string;
};

/**
 * The listed image a plan named, matched without regard to case or
 * surrounding space. Naming the default, or none, is the default.
 */
export function picked_image(
	named: string | null | undefined,
	offered: readonly OfferedImage[],
): PickedImage {
	const wanted = named?.trim().toLowerCase();

	if (!wanted) return { image: null };

	const match = offered.find(
		(image) => image.image.toLowerCase() === wanted,
	);

	if (match) return { image: match.is_default ? null : match.image };

	return {
		image: null,
		problem: offered.length
			? `${named?.trim()} is not an image a sandbox can start from. Choose one of: ${offered.map((image) => image.image).join(', ')}; or leave the image out for the default.`
			: 'This run has no sandbox, so leave the image out.',
	};
}

/** The image a run's sandbox starts from. */
export type RunImagePick = {
	image: string;
	/** The image its plan picked, when that is no longer listed. */
	replaced?: string;
};

/**
 * The image a run's sandbox starts from: the one its plan picked when
 * that is still listed, else the default.
 */
export function run_image(
	picked: string | null,
	listed: readonly Pick<SandboxImage, 'image'>[],
	default_image: string,
): RunImagePick {
	if (!picked || picked === default_image)
		return { image: default_image };

	return listed.some((image) => image.image === picked)
		? { image: picked }
		: { image: default_image, replaced: picked };
}

/**
 * Whether every run's sandbox starts from the default: no other image
 * is listed, so `run_image` gives the default whatever a plan picks.
 */
export const only_default_image = (
	listed: readonly Pick<SandboxImage, 'image'>[],
	default_image: string,
) => listed.every((image) => image.image === default_image);

/**
 * What a step's agent is told about the sandbox it works in; null
 * when nothing is known about the image.
 */
export function image_note(
	image: string,
	listed: readonly Pick<SandboxImage, 'image' | 'contents'>[],
) {
	const contents = listed.find(
		(item) => item.image === image,
	)?.contents;

	if (!contents) return null;

	return `Your sandbox started from the image ${image}. A sandbox started from it was found to have: ${contents} Work with what is installed. Before you report that something cannot be done because a tool is missing, do it with a tool that is there.`;
}
