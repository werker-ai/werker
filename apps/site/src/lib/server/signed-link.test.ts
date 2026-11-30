import { expect, test } from 'vitest';
import { read_link, sign_link, type Link } from './signed-link.ts';

const link: Link = {
	email: 'ana@example.com',
	interest: 'host',
	until: Date.now() + 60_000,
};

const token = sign_link('fixture', link);

test('a link says what was asked for', () => {
	expect(read_link('fixture', token)).toEqual(link);
});

test('a changed, foreign or old link does not work', () => {
	const other = sign_link('other', { ...link, interest: 'use' });
	const [payload] = other.split('.');
	const [, signed] = token.split('.');

	for (const wrong of [
		other,
		`${payload}.${signed}`,
		'',
		'x.y',
		sign_link('fixture', { ...link, until: Date.now() - 1 }),
	])
		expect(read_link('fixture', wrong), wrong).toBeNull();
});
