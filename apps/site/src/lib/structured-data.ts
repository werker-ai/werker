/**
 * schema.org descriptions of the site's pages, as JSON-LD: what search
 * engines and answer engines read to know what a page is about.
 */
import type { PageMeta, PostMeta } from '#lib/content.ts';
import { product } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';

/** One schema.org node; nested nodes are the same shape. */
export type JsonLd = {
	readonly [key: string]:
		| string
		| number
		| JsonLd
		| readonly JsonLd[]
		| readonly string[];
};

const organisation = {
	'@type': 'Organization',
	name: product.name,
	url: site.url,
} satisfies JsonLd;

export const website_data = {
	'@context': 'https://schema.org',
	'@type': 'WebSite',
	name: product.name,
	url: site.url,
	description: product.description,
	inLanguage: site.language,
} satisfies JsonLd;

/** Werker itself, for the landing page. No price or rating is claimed. */
export const software_data = {
	'@context': 'https://schema.org',
	'@type': 'SoftwareApplication',
	name: product.name,
	url: site.url,
	description: product.description,
	applicationCategory: 'DeveloperApplication',
	operatingSystem: 'Linux',
	license: 'https://opensource.org/license/mit',
} satisfies JsonLd;

export const page_data = (page: PageMeta) =>
	({
		'@context': 'https://schema.org',
		'@type': 'TechArticle',
		headline: page.title,
		description: page.description,
		url: absolute_url(`/${page.slug}`),
		dateModified: page.updated,
		inLanguage: site.language,
		author: organisation,
		publisher: organisation,
		about: { '@type': 'SoftwareApplication', name: product.name },
	}) satisfies JsonLd;

export const post_data = (post: PostMeta) =>
	({
		'@context': 'https://schema.org',
		'@type': 'BlogPosting',
		headline: post.title,
		description: post.description,
		url: absolute_url(`/blog/${post.slug}`),
		datePublished: post.published,
		dateModified: post.updated,
		inLanguage: site.language,
		author: organisation,
		publisher: organisation,
	}) satisfies JsonLd;

/** A question and its answer as plain text. */
export type FaqEntry = {
	readonly question: string;
	readonly answer: string;
};

export const faq_data = (entries: readonly FaqEntry[]) =>
	({
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: entries.map((entry) => ({
			'@type': 'Question',
			name: entry.question,
			acceptedAnswer: { '@type': 'Answer', text: entry.answer },
		})),
	}) satisfies JsonLd;

/**
 * The script element for a page's head. `<` is escaped so no text in
 * the data can close the element.
 */
export const json_ld_script = (data: JsonLd) =>
	`<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</${'script'}>`;
