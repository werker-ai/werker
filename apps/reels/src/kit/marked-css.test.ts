import { expect, test } from 'vitest';
import { marked_css } from './marked-css.ts';

test('a mark stands in for hover and focus', () => {
	expect(marked_css('a:hover{}')).toBe(
		'a:is(:hover,[data-reel-hover]){}',
	);
	expect(marked_css('a:focus-visible{}')).toBe(
		'a:is(:focus-visible,[data-reel-focus]){}',
	);
	expect(marked_css('a:focus-within{}')).toBe(
		'a:is(:focus-within,:has([data-reel-focus])){}',
	);
	expect(marked_css('a:focus{}')).toBe(
		'a:is(:focus,[data-reel-focus]){}',
	);
});

test('class names and media queries are left alone', () => {
	expect(marked_css('.hover\\:x:hover{}')).toBe(
		'.hover\\:x:is(:hover,[data-reel-hover]){}',
	);
	expect(marked_css('.dark\\:hover\\:focus\\:x{}')).toBe(
		'.dark\\:hover\\:focus\\:x{}',
	);
	expect(marked_css('@media (hover:hover){}')).toBe(
		'@media (hover:hover){}',
	);
});
