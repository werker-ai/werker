import {
	attachment_mb,
	max_project_bytes,
	type AttachmentLimits,
} from '@werkerai/domain';

/** The image types a model can be shown; other images are only files. */
export const model_image_types = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
] as const;

/**
 * The longest side, in pixels, an image is shrunk to in the browser
 * before it is sent: about the most a model looks at.
 */
export const attachment_image_edge = 1568;

/** A paste longer than this, in characters, becomes a file. */
export const long_paste_chars = 4000;

/** The name a paste turned into a file gets. */
export const pasted_file_name = 'pasted.txt';

/**
 * How many characters of attached text the planner is shown, for all
 * text files together; the rest it reads in the sandbox.
 */
export const attachment_text_shown = 20_000;

const name_length = 120;

/** Whether a model can be shown this file as an image. */
export function is_model_image(media_type: string) {
	return model_image_types.some((type) => type === media_type);
}

/** Whether the planner is shown this file's text. */
export function is_text_attachment(media_type: string) {
	return (
		media_type.startsWith('text/') ||
		media_type === 'application/json'
	);
}

/**
 * A file name safe to write into the attachments folder: no folders,
 * no control characters, not hidden, at most `name_length` long.
 */
export function attachment_name(name: string) {
	const base = name.split(/[\\/]/).pop() ?? '';

	const clean = base
		.replace(/\p{Cc}/gu, '')
		.trim()
		.replace(/^\.+/, '');

	if (!clean) return 'file';

	if (clean.length <= name_length) return clean;

	// Keep the extension when shortening.
	const dot = clean.lastIndexOf('.');
	const extension = dot > 0 ? clean.slice(dot).slice(0, 16) : '';

	return clean.slice(0, name_length - extension.length) + extension;
}

/**
 * The names cleaned and made unique, in order: a second `chart.png`
 * becomes `chart (2).png`.
 */
export function attachment_names(names: readonly string[]) {
	const taken = new Set<string>();

	return names.map((name) => {
		const clean = attachment_name(name);
		const dot = clean.lastIndexOf('.');
		const stem = dot > 0 ? clean.slice(0, dot) : clean;
		const extension = dot > 0 ? clean.slice(dot) : '';
		let unique = clean;

		for (let n = 2; taken.has(unique.toLowerCase()); n++)
			unique = `${stem} (${n})${extension}`;
		taken.add(unique.toLowerCase());

		return unique;
	});
}

/**
 * Why these files cannot be sent with a request, or null when they
 * can: too many, or one too large or empty.
 */
export function attachment_problem(
	files: readonly { name: string; size: number }[],
	limits: AttachmentLimits,
) {
	if (files.length > limits.count)
		return `Attach at most ${limits.count} files.`;

	const empty = files.find((file) => file.size === 0);

	if (empty) return `${empty.name} is empty.`;

	const large = files.find(
		(file) => file.size > limits.file_mb * attachment_mb,
	);

	if (large)
		return `${large.name} is larger than ${limits.file_mb} MB.`;

	if (
		files.reduce((sum, file) => sum + file.size, 0) >
		max_project_bytes
	)
		return `Attachments together exceed the project limit of ${max_project_bytes / attachment_mb} MB.`;

	return null;
}
