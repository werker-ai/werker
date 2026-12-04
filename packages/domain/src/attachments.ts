/**
 * Files a person sends with a request on /new or from the CLI. They
 * are written into the run's project under `attachments_folder`
 * (apps/site/src/content/docs/engineering/projects.md#attachments).
 */

/** Where attachments are put in the sandbox, inside /work. */
export const attachments_folder = '/work/attachments';

/**
 * The instance setting for how many files one request may carry: its
 * default, and the most an instance admin can set. The schema's
 * DEFAULT and CHECK match (`packages/db/src/schema-lists.test.ts`).
 */
export const attachment_count_limit = {
	default: 5,
	max: 10,
} as const;

/** The instance setting for the largest file, in MB. */
export const attachment_file_mb_limit = {
	default: 10,
	max: 25,
} as const;

export const attachment_mb = 1024 * 1024;

/** One attached file, as a request carries it. */
export type AttachmentInput = {
	name: string;
	media_type: string;
	/** The file's bytes, base64. */
	content: string;
};

/** An attached file as kept with its run, without its bytes. */
export type Attachment = {
	name: string;
	media_type: string;
	size: number;
};

/** What the instance allows for attachments now. */
export type AttachmentLimits = {
	count: number;
	file_mb: number;
};

/**
 * The largest request body these limits allow: every file at the
 * largest size, as base64 in a CLI's JSON, with room for the rest of
 * the request.
 */
export function attachment_request_bytes(limits: AttachmentLimits) {
	return (
		Math.ceil(
			(limits.count * limits.file_mb * attachment_mb * 4) / 3,
		) + attachment_mb
	);
}

/**
 * The largest request body the web app accepts at all, set as
 * adapter-node's BODY_SIZE_LIMIT when it starts (apps/app/start.ts):
 * the highest limits an admin can set. The admin's own limits are
 * checked when a request comes in (apps/app/src/hooks.server.ts).
 */
export const request_body_limit = attachment_request_bytes({
	count: attachment_count_limit.max,
	file_mb: attachment_file_mb_limit.max,
});
