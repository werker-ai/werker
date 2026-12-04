import {
	list_run_attachments,
	read_attachment_limits,
	type AttachmentFile,
} from '@werkerai/db';
import {
	media_type_for,
	type AttachmentInput,
} from '@werkerai/domain';
import {
	attachment_names,
	attachment_problem,
} from '@werkerai/rules';
import type { Database } from '../database.ts';

const media_type_pattern = /^[\w.+-]+\/[\w.+-]+$/;

/** How many files a request may carry and how large, as the admin set. */
export function get_attachment_limits(db: Database) {
	return read_attachment_limits(db);
}

/** What was sent with a run, without the bytes. */
export function get_run_attachments(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	return list_run_attachments(db, workspace_id, run_id);
}

/**
 * Files sent with a request, decoded, named for the attachments
 * folder and checked against the instance's limits. Throws a TypeError
 * naming what is wrong.
 */
export async function prepare_attachments(
	db: Database,
	files: readonly AttachmentInput[],
): Promise<AttachmentFile[]> {
	if (!files.length) return [];

	const names = attachment_names(files.map((file) => file.name));

	const decoded = files.map((file, index) => {
		const content = Buffer.from(file.content, 'base64');
		const type = file.media_type.trim().toLowerCase();

		return {
			name: names[index]!,
			// What the sender said, else what the name says.
			media_type: media_type_pattern.test(type)
				? type
				: media_type_for(names[index]!),
			size: content.length,
			content,
		};
	});

	const problem = attachment_problem(
		decoded,
		await read_attachment_limits(db),
	);

	if (problem) throw new TypeError(problem);

	return decoded;
}
