/** A file only ever downloaded: agents wrote it, so it is never shown. */
export const download = (
	name: string,
	content: Uint8Array,
	type = 'application/octet-stream',
) =>
	new Response(new Uint8Array(content), {
		headers: {
			'content-type': type,
			'content-length': String(content.length),
			'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, no-store',
		},
	});

/** A project's zip, named after it. */
export const download_zip = (zip: {
	name: string;
	content: Uint8Array;
}) =>
	download(
		`${zip.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'project'}.zip`,
		zip.content,
		'application/zip',
	);
