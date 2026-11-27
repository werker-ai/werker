import { expect, test } from 'vitest';
import { creation_prompt } from './generate-brief.ts';

test('a first creation is given the description alone', () => {
	expect(creation_prompt('Write a haiku.')).toBe('Write a haiku.');
});

test('creation that asked for details is given what it asked and the answers', () => {
	const prompt = creation_prompt(
		'Check my competitors each morning.',
		{
			needs: 'Sites: Which sites?',
			answer: 'Sites: a.com, b.com',
		},
	);

	expect(prompt).toMatch(/^Check my competitors each morning\.\n\n/);
	expect(prompt).toContain(
		'showed the person this:\nSites: Which sites?',
	);
	expect(prompt).toContain('They answered:\nSites: a.com, b.com');
	expect(prompt).not.toContain('Earlier questions and answers');
});

test('earlier questions and answers come before the newest', () => {
	const prompt = creation_prompt('Check the site.', {
		needs: 'Which page?',
		answer: 'About',
		history: [{ needs: 'Which site?', answer: 'Example' }],
	});

	expect(prompt.indexOf('Which site?')).toBeGreaterThan(-1);
	expect(prompt.indexOf('Which site?')).toBeLessThan(
		prompt.indexOf('Which page?'),
	);
});

test('creation that stopped for setup is told to plan again, not given an answer', () => {
	const prompt = creation_prompt('Read example.com.', {
		setup: true,
		needs: 'Not created yet.',
		answer: 'Set up. Check again.',
	});

	expect(prompt).toContain('Read example.com.');
	expect(prompt).toContain('was not set up:\nNot created yet.');
	expect(prompt).not.toContain('They answered');
});

test('a setup stop keeps the earlier questions and answers', () => {
	const prompt = creation_prompt('Read example.com.', {
		setup: true,
		needs: 'Not created yet.',
		answer: 'Set up. Check again.',
		history: [
			{ needs: 'Depth: How deep?', answer: 'Depth: Shallow' },
		],
	});

	expect(prompt).toContain('Depth: Shallow');
	expect(prompt.indexOf('Depth: Shallow')).toBeLessThan(
		prompt.indexOf('was not set up'),
	);
});
