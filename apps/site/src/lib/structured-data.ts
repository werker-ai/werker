/**
 * schema.org descriptions of the site's pages: what search engines and
 * answer engines read to know what a page is about. svead's SchemaOrg
 * writes them into the page as JSON-LD.
 */
import type { PageMeta, PostMeta } from '#lib/content.ts';
import { product } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';
import type {
	BlogPosting,
	FAQPage,
	Organization,
	SoftwareApplication,
	TechArticle,
	WebSite,
} from 'schema-dts';

const organisation = {
	'@type': 'Organization',
	name: product.name,
	url: site.url,
} satisfies Organization;

export const website_data = {
	'@type': 'WebSite',
	name: product.name,
	url: site.url,
	description: product.description,
	inLanguage: site.language,
} satisfies WebSite;

/** Werker itself, for the landing page. No price or rating is claimed. */
export const software_data = {
	'@type': 'SoftwareApplication',
	name: product.name,
	url: site.url,
	description: product.description,
	applicationCategory: 'DeveloperApplication',
	operatingSystem: 'Linux',
	license: 'https://opensource.org/license/mit',
} satisfies SoftwareApplication;

/** A page, or a doc, which has another path. */
export const page_data = (page: PageMeta, path = `/${page.slug}`) =>
	({
		'@type': 'TechArticle',
		headline: page.title,
		description: page.description,
		url: absolute_url(path),
		dateModified: page.updated,
		inLanguage: site.language,
		author: organisation,
		publisher: organisation,
		about: { '@type': 'SoftwareApplication', name: product.name },
	}) satisfies TechArticle;

export const post_data = (post: PostMeta) =>
	({
		'@type': 'BlogPosting',
		headline: post.title,
		description: post.description,
		url: absolute_url(`/blog/${post.slug}`),
		datePublished: post.published,
		dateModified: post.updated,
		inLanguage: site.language,
		author: organisation,
		publisher: organisation,
	}) satisfies BlogPosting;

/** A question and its answer as plain text. */
export type FaqEntry = {
	readonly question: string;
	readonly answer: string;
};

export const faq_data = (entries: readonly FaqEntry[]) =>
	({
		'@type': 'FAQPage',
		mainEntity: entries.map((entry) => ({
			'@type': 'Question' as const,
			name: entry.question,
			acceptedAnswer: {
				'@type': 'Answer' as const,
				text: entry.answer,
			},
		})),
	}) satisfies FAQPage;
