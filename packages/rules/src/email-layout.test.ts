import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
	email_colours,
	email_html,
	email_text,
} from './email-layout.ts';

const text = email_text({
	subject: 'Hello',
	heading: 'Hello <b>you</b>',
	paragraphs: ['One & two.'],
	action: { label: 'Go', url: 'https://example.com/#a"b' },
	footer: 'Small print.',
});

test('the text has every word and the link', () => {
	expect(text).toBe(
		'Hello <b>you</b>\n\nOne & two.\n\nGo:\nhttps://example.com/#a"b\n\n--\nSmall print.',
	);
});

test('the HTML escapes the text, draws the link as a button and loads nothing', () => {
	const html = email_html(text);

	expect(html).toContain('Hello &lt;b&gt;you&lt;/b&gt;</h1>');
	expect(html).toContain('One &amp; two.</p>');
	expect(html).toContain('href="https://example.com/#a&quot;b"');
	expect(html).toContain('>Small print.</td>');
	expect(html).not.toMatch(/<(img|script|link|style)/);
});

test('every colour is one of the theme’s', () => {
	const theme = readFileSync(
		new URL('../../ui/src/theme.css', import.meta.url),
		'utf8',
	);

	for (const colour of Object.values(email_colours))
		expect(theme).toContain(colour);
});
