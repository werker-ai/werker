/** Media types by file extension, for files Werker keeps or is sent. */
const media_types = new Map([
	['csv', 'text/csv'],
	['tsv', 'text/tab-separated-values'],
	['txt', 'text/plain'],
	['log', 'text/plain'],
	['md', 'text/markdown'],
	['json', 'application/json'],
	['jsonl', 'application/x-ndjson'],
	['xml', 'application/xml'],
	['yaml', 'application/yaml'],
	['yml', 'application/yaml'],
	['html', 'text/html'],
	['htm', 'text/html'],
	['svg', 'image/svg+xml'],
	['png', 'image/png'],
	['jpg', 'image/jpeg'],
	['jpeg', 'image/jpeg'],
	['gif', 'image/gif'],
	['webp', 'image/webp'],
	['pdf', 'application/pdf'],
	['zip', 'application/zip'],
	['gz', 'application/gzip'],
	['tar', 'application/x-tar'],
	['js', 'text/javascript'],
	['ts', 'text/plain'],
	['py', 'text/x-python'],
	['sql', 'application/sql'],
	['sh', 'text/x-shellscript'],
]);

/** A media type from a file name's extension; unknown is binary. */
export function media_type_for(name: string) {
	const extension = name.toLowerCase().split('.').at(-1) ?? '';

	return media_types.get(extension) ?? 'application/octet-stream';
}
