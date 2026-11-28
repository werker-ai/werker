import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Card from './card.svelte';
import { reviewer_change, starter } from './test-fixtures.ts';

test('a starter card shows its members, what it is for and how it has done', async () => {
	await render(Card, { starter }, { wrapper: Tooltip.Provider });

	await expect
		.element(
			page.getByRole('link', { name: 'Open starter Briefing team' }),
		)
		.toHaveAttribute('href', '/factories/teams/starter-1');
	await expect
		.element(page.getByText('Writes and checks a weekly briefing.'))
		.toBeVisible();

	const members = page.getByRole('list', { name: 'Members' });

	// The same two-letter marks as the factory chat.
	await expect
		.element(members.getByRole('listitem').nth(0))
		.toHaveTextContent('TL Team Lead');
	await expect
		.element(members.getByRole('listitem').nth(1))
		.toHaveTextContent('RE Reviewer');
	await expect
		.element(page.getByText('Used by 2 factories'))
		.toBeVisible();
	await expect
		.element(
			page.getByRole('group', {
				name: 'How its factories have done',
			}),
		)
		.toHaveTextContent(
			'Used by 2 factories 12 requests finished · 75% succeeded · typically $0.42 each',
		);
	await expect
		.element(page.getByText(/have changed since/))
		.not.toBeInTheDocument();
});

test('with too little data it says so instead of giving figures', async () => {
	await render(
		Card,
		{
			starter: {
				...starter,
				outcomes: {
					...starter.outcomes,
					finished: 1,
					done: 1,
					succeeded: 1,
					enough: false,
				},
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(
			page.getByText(
				'Too little to go on: only 1 request has finished.',
			),
		)
		.toBeVisible();
	await expect
		.element(page.getByText(/succeeded/))
		.not.toBeInTheDocument();
});

test('factories that changed since it was saved are counted', async () => {
	await render(
		Card,
		{
			starter: {
				...starter,
				drift: [
					{
						factory_id: 'f1',
						factory_name: 'Monday briefing',
						changes: [reviewer_change],
					},
					{
						factory_id: 'f2',
						factory_name: 'Friday briefing',
						changes: [reviewer_change],
					},
				],
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(
			page.getByText('2 factories have changed since this was saved'),
		)
		.toBeVisible();
});
