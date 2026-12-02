import { starter_marks } from '#lib/factory/starter.js';
import type { RunEvent, StarterChange } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import Ask from './ask.svelte';
import { change, reviewer_change, starter } from './test-fixtures.ts';

const calls = vi.hoisted(() => ({
	ask: vi.fn(),
	apply: vi.fn(),
	discard: vi.fn(),
}));

vi.mock('#lib/remote/team-changes.remote.js', () => ({
	ask_change: calls.ask,
	apply_change: calls.apply,
	discard_change: calls.discard,
}));

const said = (id: number, text: string): RunEvent => ({
	id,
	at: '2026-11-27T10:00:01Z',
	kind: 'creation',
	text,
	data: {
		type: 'creation',
		line: '0.say',
		kind: 'saying',
		text,
		done: true,
	},
});

const proposed: StarterChange = {
	...change,
	status: 'proposed',
	proposal: {
		content: starter,
		summary: 'The reviewer now checks accessibility too.',
	},
	changes: [reviewer_change],
};

function ask_with(
	current: StarterChange | null,
	events: RunEvent[] = [],
) {
	for (const call of Object.values(calls))
		call.mockReset().mockResolvedValue(undefined);

	return {
		calls,
		props: {
			current: { change: current, events },
			members: starter.members,
			marks: starter_marks(starter.members),
			editable: true,
			target: { kind: 'starter', id: 'starter-1' } as const,
		},
	};
}

const box = () =>
	page.getByRole('textbox', {
		name: 'What should change in this starter?',
	});

test('with nothing asked, a request is typed, with @ offering the members', async () => {
	const { calls, props } = ask_with(null);

	await render(Ask, { props });
	await box().click();
	await userEvent.keyboard('make @rev');
	await expect
		.element(page.getByRole('option', { name: /Reviewer/ }))
		.toBeVisible();
	await userEvent.keyboard('{Enter}also check accessibility{Enter}');
	expect(calls.ask).toHaveBeenCalledExactlyOnceWith({
		target: { kind: 'starter', id: 'starter-1' },
		request: 'make @reviewer also check accessibility',
	});
	await expect.element(box()).toHaveValue('');
});

test('while working it shows what the model last said, and no box', async () => {
	const { props } = ask_with(change, [
		said(1, 'Reading the reviewer.'),
	]);

	await render(Ask, { props });
	await expect
		.element(page.getByText('Working out the change…'))
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'ada@example.com asked: make the reviewer also check accessibility',
			),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('Reading the reviewer.'))
		.toBeVisible();
	await expect.element(box()).not.toBeInTheDocument();
});

test('a proposal shows its summary and diff, and is applied or discarded', async () => {
	const { calls, props } = ask_with(proposed);

	await render(Ask, { props });

	const proposal = page.getByRole('group', {
		name: 'Proposed change',
	});

	await expect
		.element(
			proposal.getByText(
				'The reviewer now checks accessibility too.',
			),
		)
		.toBeVisible();
	await expect
		.element(
			proposal
				.getByRole('region', { name: 'Reviewer' })
				.getByText('Check facts and accessibility'),
		)
		.toBeVisible();
	await expect.element(box()).not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Apply' }).click();
	expect(calls.apply).toHaveBeenCalledExactlyOnceWith('change-1');
	await page.getByRole('button', { name: 'Discard' }).click();
	expect(calls.discard).toHaveBeenCalledExactlyOnceWith('change-1');
});

test('a stale proposal cannot be applied, and asking again fills the box', async () => {
	const { calls, props } = ask_with({ ...proposed, stale: true });

	await render(Ask, { props });
	await expect
		.element(
			page.getByText(/The starter changed after this was proposed/),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Apply' }))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Ask again' }).click();
	await expect
		.element(box())
		.toHaveValue('make the reviewer also check accessibility');
	expect(calls.apply).not.toHaveBeenCalled();
});

test('a failed change says why, and the box is there to ask again', async () => {
	const { props } = ask_with({
		...change,
		status: 'failed',
		error: 'The model offered no proposal.',
	});

	await render(Ask, { props });
	await expect
		.element(page.getByText('The change was not worked out'))
		.toBeVisible();
	await expect
		.element(page.getByText('The model offered no proposal.'))
		.toBeVisible();
	await expect.element(box()).toBeVisible();
});

test('applied and discarded changes go back to the box', async () => {
	const { props } = ask_with({ ...proposed, status: 'applied' });
	const view = await render(Ask, { props });

	await expect.element(box()).toBeVisible();
	await view.rerender({
		current: {
			change: { ...proposed, status: 'discarded' },
			events: [],
		},
	});
	await expect.element(box()).toBeVisible();
	await expect
		.element(page.getByRole('group', { name: 'Proposed change' }))
		.not.toBeInTheDocument();
});
