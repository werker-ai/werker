import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Fixture from './followed-feed.test-fixture.svelte';

const scroller = () => {
	const element = page.getByTestId('room-feed').element();

	if (!(element instanceof HTMLElement))
		throw new Error('No scroller');

	return element;
};

const gap = () => {
	const element = scroller();

	return (
		element.scrollHeight - element.scrollTop - element.clientHeight
	);
};

test('a room opens at its bottom and follows new content while the person is there', async () => {
	const view = await render(Fixture, { lines: 20 });

	await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
	await expect.poll(gap).toBeLessThan(2);
	await view.rerender({ lines: 30 });
	await expect.element(page.getByText('Line 30')).toBeInTheDocument();
	await expect.poll(gap).toBeLessThan(2);
	await expect
		.element(page.getByRole('button', { name: 'New messages' }))
		.not.toBeInTheDocument();
});

test('content that arrives before the opening scroll is reported is followed', async () => {
	const view = await render(Fixture, { lines: 20 });

	// The room scrolls to its bottom in one frame, and the browser
	// reports that scroll at the start of the next: grow in between.
	while (scroller().scrollTop === 0)
		await new Promise((done) => requestAnimationFrame(done));
	await new Promise((done) => setTimeout(done));
	await view.rerender({ lines: 30 });
	await expect.poll(gap).toBeLessThan(2);
});

test('scrolled up, the person stays put and is offered the new messages', async () => {
	const view = await render(Fixture, { lines: 20 });

	await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
	scroller().scrollTo({ top: 0, behavior: 'instant' });
	await expect.poll(() => scroller().scrollTop).toBe(0);
	// The scroll event arrives with the next frame.
	await new Promise((done) =>
		requestAnimationFrame(() => requestAnimationFrame(done)),
	);
	await view.rerender({ lines: 30 });
	await expect.element(page.getByText('Line 30')).toBeInTheDocument();

	const button = page.getByRole('button', { name: 'New messages' });

	await expect.element(button).toBeVisible();
	expect(scroller().scrollTop).toBe(0);
	// Without the stylesheet the button is not sticky, and moving the
	// pointer to it would scroll the feed: click it in place.
	const element = button.element();

	if (element instanceof HTMLElement) element.click();
	await expect.poll(gap).toBeLessThan(2);
	await expect.element(button).not.toBeInTheDocument();
});

test('content the person opened is not offered as new messages', async () => {
	const view = await render(Fixture, { lines: 20 });

	await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
	scroller().scrollTo({ top: 0, behavior: 'instant' });
	await new Promise((done) =>
		requestAnimationFrame(() => requestAnimationFrame(done)),
	);
	await view.rerender({ lines: 20, opened: true });
	await expect
		.element(page.getByText('A fold the person opened'))
		.toBeInTheDocument();
	await new Promise((done) => setTimeout(done, 100));
	expect(scroller().scrollTop).toBe(0);
	await expect
		.element(page.getByRole('button', { name: 'New messages' }))
		.not.toBeInTheDocument();
});
