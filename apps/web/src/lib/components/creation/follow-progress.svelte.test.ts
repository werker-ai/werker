import { expect, test } from 'vitest';
import { follow_progress, near_bottom } from './follow-progress.ts';

const frame = () =>
	new Promise((done) => requestAnimationFrame(done));

/** A 100px scroll area holding the followed progress. */
function setup() {
	const area = document.createElement('div');
	area.style.cssText = 'height: 100px; overflow-y: auto';
	const node = document.createElement('div');
	area.append(node);
	document.body.append(area);

	const line = (text: string) => {
		const p = document.createElement('p');
		p.style.height = '60px';
		p.textContent = text;
		node.append(p);
	};

	return { area, node, line, stop: follow_progress(node) };
}

test('near the bottom is within 80px of it', () => {
	expect(
		near_bottom({
			scrollTop: 0,
			scrollHeight: 300,
			clientHeight: 100,
		}),
	).toBe(false);
	expect(
		near_bottom({
			scrollTop: 130,
			scrollHeight: 300,
			clientHeight: 100,
		}),
	).toBe(true);
});

test('new lines stay in view, unless the person scrolled up', async () => {
	const { area, line, stop } = setup();

	for (const text of ['one', 'two', 'three', 'four']) line(text);
	await frame();
	expect(near_bottom(area)).toBe(true);

	area.scrollTop = 0;
	area.dispatchEvent(new Event('scroll'));
	line('five');
	await frame();
	expect(area.scrollTop).toBe(0);

	stop();
	area.remove();
});

test('a card that needs the person is scrolled to', async () => {
	const { area, node, line, stop } = setup();

	for (const text of ['one', 'two', 'three', 'four']) line(text);
	area.scrollTop = 0;
	area.dispatchEvent(new Event('scroll'));

	const wrapper = document.createElement('div');
	wrapper.dataset.needsYou = 'true';
	const card = document.createElement('form');
	card.style.height = '120px';
	wrapper.append(card);
	node.append(wrapper);

	await expect
		.poll(
			() =>
				card.getBoundingClientRect().top -
				area.getBoundingClientRect().top,
		)
		.toBeLessThan(5);

	stop();
	area.remove();
});
