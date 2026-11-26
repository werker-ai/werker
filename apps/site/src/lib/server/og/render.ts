/**
 * Draws a share card as SVG and renders it to PNG with Resvg (WASM).
 * It runs only while the site is built: each card is prerendered to a
 * file. The fonts and the WASM module are bundled as inline data, so
 * rendering reads nothing from disk or the network.
 */
import { chrome_copy } from '#lib/messaging.ts';
import { card_height, card_width, type Card } from '#lib/og/cards.ts';
import { xml_text } from '#lib/server/machine-files.ts';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import regular_font from './fonts/inter-400.ttf?inline';
import bold_font from './fonts/inter-700.ttf?inline';

const decode_data_url = (data_url: string) =>
	Uint8Array.from(
		atob(data_url.slice(data_url.indexOf(',') + 1)),
		(character) => character.charCodeAt(0),
	);

const font_options = {
	font: {
		fontBuffers: [regular_font, bold_font].map(decode_data_url),
		defaultFontFamily: 'Inter',
	},
};

let wasm_ready: Promise<void> | undefined;

/** Starts Resvg once, however many cards are asked for at the same time. */
async function initialize_wasm() {
	wasm_ready ??= (async () => {
		const { default: data_url } =
			await import('@resvg/resvg-wasm/index_bg.wasm?url&inline');

		await initWasm(decode_data_url(data_url));
	})();
	await wasm_ready;
}

// The logo's colours (packages/ui/src/theme.css): the card is the
// logo's graphite tile, with the accent on the result node only.
const ground = '#15171a';
const ink = '#eceef0';
const accent = '#d7ff3a';
const quiet = '#9aa1a8';
const rule = '#2c3036';

/** The widest a line of text may be: the card less its margins. */
const text_width = card_width - 160;

type TextStyle = { readonly size: number; readonly weight: number };

/** How wide a line would be drawn, measured by Resvg itself. */
function measure(text: string, style: TextStyle) {
	const renderer = new Resvg(
		`<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="160"><text y="100" font-family="Inter" font-size="${style.size}" font-weight="${style.weight}">${xml_text(text)}</text></svg>`,
		font_options,
	);

	try {
		const bounds = renderer.getBBox();

		try {
			return bounds?.width ?? 0;
		} finally {
			bounds?.free();
		}
	} finally {
		renderer.free();
	}
}

/** The text as lines no wider than the card's text column. */
export function wrap_text(text: string, style: TextStyle) {
	const lines: string[] = [];
	let line = '';

	for (const word of text.split(/\s+/)) {
		const candidate = line ? `${line} ${word}` : word;

		if (line && measure(candidate, style) > text_width) {
			lines.push(line);
			line = word;
		} else {
			line = candidate;
		}
	}

	if (line) lines.push(line);

	return lines;
}

/** At most `count` lines; the last ends in an ellipsis when some were cut. */
export const clamp_lines = (
	lines: readonly string[],
	count: number,
) =>
	lines.length <= count
		? [...lines]
		: [
				...lines.slice(0, count - 1),
				`${lines[count - 1]?.replace(/[\s.,;:]+$/, '') ?? ''}…`,
			];

// The mark from packages/ui/src/components/logo.svelte, in its 48 box.
const mark = `<g transform="translate(80 56) scale(1.25)" fill="${ink}">
	<polyline points="6,12 16,36 24,18 32,36 42,12" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>
	<circle cx="6" cy="12" r="5.5"/><circle cx="16" cy="36" r="5.5"/><circle cx="24" cy="18" r="5.5"/><circle cx="32" cy="36" r="5.5"/>
	<circle cx="42" cy="12" r="5.5" fill="${accent}"/>
</g>`;

/** The card as SVG: the mark, the category, the title and the description. */
export function card_svg(card: Card) {
	// A long title is set smaller, so three lines leave room below.
	const long_title =
		wrap_text(card.title, { size: 72, weight: 700 }).length > 2;

	const title = long_title
		? { size: 58, weight: 700, step: 70 }
		: { size: 72, weight: 700, step: 86 };

	const title_lines = clamp_lines(wrap_text(card.title, title), 3);
	const description_top = 262 + title_lines.length * title.step;

	// The description takes the lines left above the rule.
	const room = Math.max(
		1,
		Math.floor((510 - description_top) / 42) + 1,
	);

	const description_lines = clamp_lines(
		wrap_text(card.description, { size: 30, weight: 400 }),
		Math.min(room, 3),
	);

	const { domain, note } = chrome_copy.card;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${card_width}" height="${card_height}">
	<rect width="${card_width}" height="${card_height}" fill="${ground}"/>
	${mark}
	<g font-family="Inter">
		<text x="152" y="100" font-size="38" font-weight="700" letter-spacing="-1.5" fill="${ink}">werker</text>
		<text x="80" y="190" font-size="24" fill="${accent}">${xml_text(card.category)}</text>
		${title_lines.map((line, index) => `<text x="77" y="${276 + index * title.step}" font-size="${title.size}" font-weight="700" letter-spacing="-1.5" fill="${ink}">${xml_text(line)}</text>`).join('')}
		${description_lines.map((line, index) => `<text x="80" y="${description_top + index * 42}" font-size="30" fill="${quiet}">${xml_text(line)}</text>`).join('')}
		<path d="M80 540H${card_width - 80}" stroke="${rule}" stroke-width="2"/>
		<text x="80" y="586" font-size="24" fill="${ink}">${xml_text(domain)}</text>
		<text x="${card_width - 80}" y="586" text-anchor="end" font-size="24" fill="${quiet}">${xml_text(note)}</text>
	</g>
</svg>`;
}

/** The card as a PNG file's bytes. */
export async function render_card(
	card: Card,
): Promise<Uint8Array<ArrayBuffer>> {
	await initialize_wasm();

	const renderer = new Resvg(card_svg(card), font_options);

	try {
		const image = renderer.render();

		try {
			return new Uint8Array(image.asPng());
		} finally {
			image.free();
		}
	} finally {
		renderer.free();
	}
}
