/**
 * The files written for programs, not people: the llms.txt index, the
 * whole site as one markdown file, the sitemap, robots.txt and the
 * blog's feed. Each is built from the same lists as the pages.
 */
import { pages, posts } from '#lib/content.ts';
import { doc_path } from '#lib/docs/links.ts';
import { blog_copy, product } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';
import { docs } from './docs.ts';
import {
	doc_markdown,
	page_markdown,
	post_markdown,
} from './markdown.ts';

const xml_escapes = new Map([
	['&', '&amp;'],
	['<', '&lt;'],
	['>', '&gt;'],
	['"', '&quot;'],
	["'", '&apos;'],
]);

export const xml_text = (text: string) =>
	text.replace(
		/[&<>"']/g,
		(character) => xml_escapes.get(character) ?? '',
	);

const state_note =
	'Werker is early: it works end to end on one machine, and its own instance is live on one server. Each page says what is built, how far it has been tested and what is planned.';

/**
 * The index an agent reads first (llmstxt.org): what Werker is, then
 * each page as a link to its markdown with one line on what it answers.
 */
export function llms_index() {
	const page_lines = pages.map(
		(page) =>
			`- [${page.title}](${absolute_url(`/${page.slug}.md`)}): ${page.description}`,
	);

	const post_lines = posts.map(
		(post) =>
			`- [${post.title}](${absolute_url(`/blog/${post.slug}.md`)}): ${post.description}`,
	);

	const doc_lines = docs.map(
		(doc) =>
			`- [${doc.title}](${absolute_url(`/docs/${doc.slug}.md`)}): ${doc.description}`,
	);

	return [
		`# ${product.name}`,
		'',
		`> ${product.description}`,
		'',
		state_note,
		'',
		`Every page is also served as markdown at its address plus \`.md\`. The whole site in one file: ${absolute_url('/llms-full.txt')}`,
		'',
		'## Pages',
		'',
		...page_lines,
		'',
		'## Docs',
		'',
		...doc_lines,
		...(post_lines.length > 0
			? ['', '## Blog', '', ...post_lines]
			: []),
		'',
	].join('\n');
}

/** Every page, doc and post as one markdown file. */
export function llms_full() {
	const documents = [
		...pages.map((page) => page_markdown(page.slug)),
		...docs.map((doc) => doc_markdown(doc.slug)),
		...posts.map((post) => post_markdown(post.slug)),
	].filter((text) => text !== undefined);

	return [
		`# ${product.name}: the whole site`,
		'',
		`> ${product.description}`,
		'',
		state_note,
		'',
		documents.join('\n---\n\n'),
	].join('\n');
}

const sitemap_entry = (path: string, modified?: string) =>
	[
		'\t<url>',
		`\t\t<loc>${xml_text(absolute_url(path))}</loc>`,
		...(modified ? [`\t\t<lastmod>${modified}</lastmod>`] : []),
		'\t</url>',
	].join('\n');

export function sitemap() {
	const latest = [...pages, ...posts]
		.map((entry) => entry.updated)
		.sort()
		.at(-1);

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		sitemap_entry('/', latest),
		...pages.map((page) =>
			sitemap_entry(`/${page.slug}`, page.updated),
		),
		...docs.map((doc) =>
			sitemap_entry(doc_path(doc.slug), doc.updated),
		),
		sitemap_entry('/docs/graph'),
		sitemap_entry('/docs/search'),
		sitemap_entry('/blog', posts[0]?.updated),
		...posts.map((post) =>
			sitemap_entry(`/blog/${post.slug}`, post.updated),
		),
		'</urlset>',
		'',
	].join('\n');
}

/**
 * Everything may be read by anyone, crawlers of AI products included:
 * the site exists to be read by them.
 */
export const robots = () =>
	[
		'User-agent: *',
		'Allow: /',
		'',
		`Sitemap: ${absolute_url('/sitemap.xml')}`,
		'',
	].join('\n');

const feed_item = (post: (typeof posts)[number]) =>
	[
		'\t\t<item>',
		`\t\t\t<title>${xml_text(post.title)}</title>`,
		`\t\t\t<link>${xml_text(absolute_url(`/blog/${post.slug}`))}</link>`,
		`\t\t\t<guid>${xml_text(absolute_url(`/blog/${post.slug}`))}</guid>`,
		`\t\t\t<pubDate>${new Date(`${post.published}T00:00:00Z`).toUTCString()}</pubDate>`,
		`\t\t\t<description>${xml_text(post.description)}</description>`,
		'\t\t</item>',
	].join('\n');

/** The blog as RSS 2.0: each post's title, address, date and summary. */
export const blog_feed = () =>
	[
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0">',
		'\t<channel>',
		`\t\t<title>${xml_text(blog_copy.feed_title)}</title>`,
		`\t\t<link>${xml_text(absolute_url('/blog'))}</link>`,
		`\t\t<description>${xml_text(blog_copy.description)}</description>`,
		`\t\t<language>${site.language}</language>`,
		...posts.map(feed_item),
		'\t</channel>',
		'</rss>',
		'',
	].join('\n');
