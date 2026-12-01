/**
 * `docs/glossary.md`, at the root of the repository: where to look for
 * what, for an agent or a person working in it. Generated from the
 * docs, so there is nothing to keep in step by hand.
 */
import type { PageMeta } from '#lib/content.ts';
import { is_engineering } from '#lib/docs/links.ts';
import { doc_headings, docs } from './docs.ts';

const folder = '../apps/site/src/content/docs';

const file_link = (text: string, slug: string, id = '') =>
	`[${text}](${folder}/${slug}.md${id && `#${id}`})`;

/** A doc as the glossary lists it: what it is, its names, its sections. */
function entry({ slug, title, description, aliases }: PageMeta) {
	const sections = doc_headings(slug).flatMap(({ id, text, depth }) =>
		depth === 2 ? [file_link(text, slug, id)] : [],
	);

	return [
		`### ${title}`,
		'',
		`${file_link(title, slug)}: ${description}`,
		'',
		...(aliases.length > 0
			? [`- **Also:** ${aliases.join(', ')}`]
			: []),
		...(sections.length > 0
			? [`- **Sections:** ${sections.join(', ')}`]
			: []),
		'',
	].join('\n');
}

const entries = (engineering: boolean) =>
	docs
		.filter(({ slug }) => is_engineering(slug) === engineering)
		.map(entry)
		.join('\n');

export const glossary = () =>
	`<!-- Generated from apps/site/src/content/docs by \`pnpm docs:glossary\`; do not edit. -->

# Glossary

Where Werker's docs are. They are all in \`apps/site/src/content/docs/\`
and are published at https://werker.cloud/docs. To search them by
section, run \`pnpx @wiki0/cli search "<words>"\`.

## Using and running Werker

${entries(false)}
## Working on the code

${entries(true)}`;
