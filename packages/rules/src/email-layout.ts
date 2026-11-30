/** What an email says. It is stored and queued as text only. */
export type EmailWords = {
	subject: string;
	heading: string;
	paragraphs: readonly string[];
	/** The one thing to do: a button. */
	action?: { label: string; url: string };
	/** Small print under the card. */
	footer?: string;
};

const footer_mark = '--\n';

const action_pattern = /^(.+):\n(https?:\/\/\S+)$/;

/** The words as text, in the shape `email_html` draws. */
export const email_text = (words: EmailWords) =>
	[
		words.heading,
		...words.paragraphs,
		...(words.action
			? [`${words.action.label}:\n${words.action.url}`]
			: []),
		...(words.footer ? [`${footer_mark}${words.footer}`] : []),
	].join('\n\n');

/** The theme's light colours (`packages/ui/src/theme.css`): mail has no tokens. */
export const email_colours = {
	ground: '#f4f5ee',
	card: '#ffffff',
	border: '#ccd4c7',
	text: '#19231f',
	muted: '#506052',
	brand: '#d7ff3a',
	brand_ground: '#15171a',
	brand_ink: '#eceef0',
} as const;

const escapes = new Map([
	['&', '&amp;'],
	['<', '&lt;'],
	['>', '&gt;'],
	['"', '&quot;'],
	["'", '&#39;'],
]);

const escaped = (text: string) =>
	text.replace(/[&<>"']/g, (found) => escapes.get(found) ?? '');

const c = email_colours;

const font =
	"'Space Grotesk', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** A button as a table cell, which every mail program draws. */
const button = (label: string, url: string) =>
	`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 20px"><tr><td bgcolor="${c.brand}" style="border-radius:8px"><a href="${escaped(url)}" style="display:inline-block;padding:13px 24px;font:600 16px/20px ${font};color:${c.brand_ground};text-decoration:none">${escaped(label)}</a></td></tr></table>
<p style="margin:0;font-size:13px;line-height:20px;color:${c.muted}">${escaped(url)}</p>`;

function block(text: string) {
	const [, label, url] = action_pattern.exec(text) ?? [];

	return label && url
		? button(label, url)
		: `<p style="margin:0 0 14px;font-size:16px;line-height:25px;color:${c.text}">${escaped(text)}</p>`;
}

/**
 * An email's text in Werker's layout: its first paragraph is the
 * heading, a label and a link are a button, and what follows `--` is
 * the small print.
 */
export function email_html(text: string) {
	const [heading = '', ...rest] = text.split('\n\n');
	const blocks = rest.filter((part) => !part.startsWith(footer_mark));
	const footer = rest.find((part) => part.startsWith(footer_mark));

	return `<!doctype html>
<html lang="en-GB">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:${c.ground};word-break:break-word">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.ground}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${font}">
<tr><td bgcolor="${c.brand_ground}" style="padding:20px 32px;border-radius:12px 12px 0 0;font-size:20px;font-weight:700;color:${c.brand_ink}">Werker<span style="color:${c.brand}">.</span></td></tr>
<tr><td bgcolor="${c.card}" style="padding:32px;border:1px solid ${c.border};border-top:0;border-radius:0 0 12px 12px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:30px;font-weight:600;color:${c.text}">${escaped(heading)}</h1>
${blocks.map(block).join('\n')}
</td></tr>
${footer ? `<tr><td style="padding:20px 32px;font-size:13px;line-height:20px;color:${c.muted}">${escaped(footer.slice(footer_mark.length))}</td></tr>` : ''}
</table></td></tr></table>
</body></html>`;
}
