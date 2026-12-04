import { attachment_text_shown } from '@werkerai/rules';
import { expect, test } from 'vitest';
import { with_attachments } from '../workflow/generate/brief.ts';
import { attachments_note } from './attachments.ts';

const file = (name: string, media_type: string, text: string) => ({
	name,
	media_type,
	size: text.length,
	content: Buffer.from(text),
});

const csv = file('sales.csv', 'text/csv', 'month,total\njan,3');
const png = file('chart.png', 'image/png', 'not really a png');
const pdf = file('report.pdf', 'application/pdf', '%PDF');

test('nothing attached adds nothing to the prompt', () => {
	const attached = attachments_note([], {
		images: true,
		sandbox: true,
	});

	expect(with_attachments('Sum it', attached)).toBe('Sum it');
});

test('the planner is told where files are and shown text and images', () => {
	const attached = attachments_note([csv, png, pdf], {
		images: true,
		sandbox: true,
	});

	expect(attached.note).toContain(
		'/work/attachments/sales.csv (text/csv',
	);
	expect(attached.note).toContain('/work/attachments/report.pdf');
	expect(attached.note).toContain('steps can read and use them');
	expect(attached.note).toContain('month,total\njan,3');
	expect(attached.note).not.toContain('%PDF');
	expect(attached.images).toEqual([
		{
			type: 'image',
			data: png.content.toString('base64'),
			mimeType: 'image/png',
		},
	]);

	expect(with_attachments('Sum it', attached)).toEqual([
		{ type: 'text', text: `Sum it\n\n${attached.note}` },
		...attached.images,
	]);
});

test('a model that cannot see images gets only the text', () => {
	const attached = attachments_note([png], {
		images: false,
		sandbox: true,
	});

	expect(attached.images).toEqual([]);
	expect(with_attachments('Look', attached)).toBe(
		`Look\n\n${attached.note}`,
	);
});

test('without a sandbox the planner is told steps cannot open them', () => {
	const { note } = attachments_note([csv], {
		images: false,
		sandbox: false,
	});

	expect(note).toContain('steps cannot open them');
});

test('long text is cut, across all files together', () => {
	const long = file(
		'a.txt',
		'text/plain',
		'x'.repeat(attachment_text_shown),
	);

	const more = file('b.txt', 'text/plain', 'never shown');

	const { note } = attachments_note([long, more], {
		images: false,
		sandbox: true,
	});

	expect(note).not.toContain('never shown');
	expect(note).toContain('x'.repeat(attachment_text_shown));
	expect(note).not.toContain('x'.repeat(attachment_text_shown + 1));
});
