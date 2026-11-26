import { describe, expect, it } from 'vitest';
import { faq_entries, plain_text } from './faq.ts';

describe('faq_entries', () => {
	it('pairs each ## heading with the text under it', () => {
		const source = [
			'---',
			'title: Questions',
			'---',
			'',
			'An introduction that is no answer.',
			'',
			'## Is it open source?',
			'',
			'Planned, under the [MIT licence](/pricing).',
			'',
			'## What does it need?',
			'',
			'- A Linux server',
			'- `docker`',
		].join('\n');

		expect(faq_entries(source)).toEqual([
			{
				question: 'Is it open source?',
				answer: 'Planned, under the MIT licence.',
			},
			{
				question: 'What does it need?',
				answer: 'A Linux server docker',
			},
		]);
	});

	it('leaves out a heading with nothing under it', () => {
		expect(faq_entries('## Empty\n\n## Full\n\nYes.')).toEqual([
			{ question: 'Full', answer: 'Yes.' },
		]);
	});
});

describe('plain_text', () => {
	it('drops code fences and keeps link text', () => {
		expect(
			plain_text(
				'Run **this**:\n\n```sh\nls\n```\n\nSee [docs](/x).',
			),
		).toBe('Run this: See docs.');
	});
});
