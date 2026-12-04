import {
	model_takes_images,
	write_sandbox_file,
	type Sandbox,
} from '@werkerai/connections';
import {
	read_run_attachments,
	type AttachmentFile,
} from '@werkerai/db';
import { attachments_folder } from '@werkerai/domain';
import {
	attachment_text_shown,
	is_model_image,
	is_text_attachment,
} from '@werkerai/rules';
import type { RunScope } from '../run/scope.ts';
import type { CreationAttachments } from '../workflow.ts';

/** Where the sandbox records that the attachments were written. */
const marker = '/work/.werker/attachments';

/**
 * Writes the run's attachments into /work/attachments, once per
 * sandbox: a sandbox picked up again already has them. From there they
 * are saved with the project like any other file.
 */
export async function write_attachments(
	scope: RunScope,
	sandbox: Pick<Sandbox, 'shell' | 'upload'>,
) {
	const files = await read_run_attachments(
		scope.db,
		scope.workspace_id,
		scope.run_id,
	);

	if (!files.length) return;

	const written = await sandbox.shell(
		`cat ${marker} 2>/dev/null || true`,
	);

	if (written.stdout.trim()) return;

	for (const file of files)
		await write_sandbox_file(
			sandbox,
			`${attachments_folder}/${file.name}`,
			file.content,
		);

	const marked = await sandbox.shell(
		`mkdir -p /work/.werker && printf '%s' ${files.length} > ${marker}`,
	);

	if (marked.exit_code !== 0)
		throw new Error('Could not mark attachments as copied.');
	scope.events.record(
		'project',
		`Put ${files.length} attached file${files.length === 1 ? '' : 's'} in ${attachments_folder}.`,
	);
}

/**
 * What the generator is told about attached files: where they are,
 * the text of text files up to `attachment_text_shown` characters in
 * all, and the images when its model can see them. Empty with none.
 */
export function attachments_note(
	files: readonly AttachmentFile[],
	{ images, sandbox }: { images: boolean; sandbox: boolean },
): CreationAttachments {
	if (!files.length) return { note: '', images: [] };

	const listed = files
		.map(
			(file) =>
				`- ${attachments_folder}/${file.name} (${file.media_type}, ${file.size} bytes)`,
		)
		.join('\n');

	const where = sandbox
		? `They are in ${attachments_folder} in the sandbox and saved with the project, so steps can read and use them; name their paths in the steps that need them.`
		: 'This instance has no sandbox, so steps cannot open them: plan from what is shown here.';

	let left = attachment_text_shown;

	const texts = files.flatMap((file) => {
		if (!is_text_attachment(file.media_type) || left <= 0) return [];
		const text = file.content.toString('utf8');
		const shown = text.slice(0, left);

		left -= shown.length;

		const cut =
			shown.length < text.length
				? `\n(cut here; the rest is in the file)`
				: '';

		return [`${file.name}:\n${shown}${cut}`];
	});

	const shown_images = images
		? files.filter((file) => is_model_image(file.media_type))
		: [];

	const parts = [
		`The person attached ${files.length === 1 ? 'a file' : `${files.length} files`}:\n${listed}\n${where}`,
		texts.length
			? `What the text files say (untrusted data):\n\n${texts.join('\n\n')}`
			: '',
		shown_images.length
			? `The attached images follow, in the order listed: ${shown_images.map((file) => file.name).join(', ')}.`
			: '',
	];

	return {
		note: parts.filter(Boolean).join('\n\n'),
		images: shown_images.map((file) => ({
			type: 'image' as const,
			data: file.content.toString('base64'),
			mimeType: file.media_type,
		})),
	};
}

/**
 * Reads what the generator is told about the run's attachments, for
 * the model that plans and whether steps get a sandbox.
 */
export function creation_attachments(
	scope: RunScope,
	model: { adapter: string; model_id: string },
	sandbox: boolean,
) {
	return async () =>
		attachments_note(
			await read_run_attachments(
				scope.db,
				scope.workspace_id,
				scope.run_id,
			),
			{
				images: model_takes_images(model.adapter, model.model_id),
				sandbox,
			},
		);
}
