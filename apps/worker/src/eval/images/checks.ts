import type { SandboxImage } from '@werkerai/domain';
import type { ImageCase } from './cases.ts';

type Listed = Pick<SandboxImage, 'image' | 'contents'>;

/**
 * Whether a probe found `word` installed in an image. What a probe
 * lists after "Not installed:" is what the image lacks, so a word
 * found only there does not count.
 */
export function image_has(contents: string | null, word: string) {
	const installed = (contents ?? '').split('Not installed:')[0] ?? '';

	return new RegExp(`\\b${word}\\b`, 'i').test(installed);
}

/** The listed images a probe found `word` installed in. */
export function images_with(images: readonly Listed[], word: string) {
	return images.filter((image) => image_has(image.contents, word));
}

/** What a finished run showed, for a case to be checked against. */
export type RunEvidence = {
	status: string;
	/** The run's result and error, as text. */
	text: string;
	/** The image its plan picked; null for the default. */
	picked: string | null;
	/** The image its sandbox was created from; null when none was created. */
	started_from: string | null;
	/** The names of the files its steps kept. */
	kept: readonly string[];
};

/**
 * Why a run does not pass its case, as short lines; empty when it
 * passes. `default_image` is what a run starts from when its plan
 * picked none.
 */
export function run_problems(
	test: Pick<ImageCase, 'uses' | 'keeps' | 'contains'>,
	evidence: RunEvidence,
	images: readonly Listed[],
	default_image: string,
) {
	const problems: string[] = [];
	const planned = evidence.picked ?? default_image;

	if (evidence.status !== 'done')
		problems.push(`ended ${evidence.status}`);

	if (
		test.uses &&
		!images_with(images, test.uses).some(
			(image) => image.image === planned,
		)
	)
		problems.push(
			`the plan picked ${planned}, which was not found to have ${test.uses}`,
		);

	if (evidence.started_from === null)
		problems.push('no sandbox was created');
	else if (evidence.started_from !== planned)
		problems.push(
			`the sandbox started from ${evidence.started_from}, not the planned ${planned}`,
		);

	for (const endings of test.keeps ?? [])
		if (
			!evidence.kept.some((name) =>
				endings.split('|').some((ending) => name.endsWith(ending)),
			)
		)
			problems.push(`kept no ${endings.replace('|', ' or ')} file`);

	for (const expected of test.contains ?? [])
		if (!evidence.text.toLowerCase().includes(expected.toLowerCase()))
			problems.push(`the result does not contain ${expected}`);

	return problems;
}

/**
 * Why a second run of the saved agent or workflow does not pass:
 * it must finish, and start from the image the first run planned.
 */
export function rerun_problems(
	first: Pick<RunEvidence, 'picked'>,
	again: Pick<RunEvidence, 'status' | 'started_from'>,
	default_image: string,
) {
	const planned = first.picked ?? default_image;
	const problems: string[] = [];

	if (again.status !== 'done') problems.push(`ended ${again.status}`);

	if (again.started_from !== planned)
		problems.push(
			`the sandbox started from ${again.started_from ?? 'nothing'}, not the saved ${planned}`,
		);

	return problems;
}
