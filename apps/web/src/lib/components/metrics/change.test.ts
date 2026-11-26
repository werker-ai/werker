import { expect, test } from 'vitest';
import { shown_change } from './change.ts';

const title = 'Against the last 7 days before';

test('a change reads as a percentage, good or bad by which way is better', () => {
	// Cost went down a quarter: good.
	expect(shown_change(-0.25, { better: 'down', title })).toEqual({
		text: '25%',
		up: false,
		tone: 'good',
		title,
	});
	// Cost went up: bad.
	expect(
		shown_change(0.126, { better: 'down', title }),
	).toMatchObject({ text: '13%', up: true, tone: 'bad' });
	// Volume is neither.
	expect(shown_change(0.5, { better: null, title })).toMatchObject({
		tone: 'neutral',
	});
});

test('a rate changes in points', () => {
	expect(
		shown_change(0.1, { better: 'up', points: true, title }),
	).toMatchObject({ text: '10 pts', up: true, tone: 'good' });
});

test('no change is shown when there is none, or it rounds to nothing', () => {
	expect(shown_change(null, { better: 'up', title })).toBeNull();
	expect(shown_change(0, { better: 'up', title })).toBeNull();
	expect(shown_change(0.004, { better: 'up', title })).toBeNull();
});
