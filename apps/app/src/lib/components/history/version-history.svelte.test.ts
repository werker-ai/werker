import type { HistoryEntry } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import VersionHistory from './version-history.svelte';

const entry = (
	version: number,
	rest: Partial<HistoryEntry> = {},
): HistoryEntry => ({
	id: `version-${version}`,
	entity_type: 'agent',
	entity_id: 'agent-1',
	version,
	source: 'user',
	actor_user_id: 'user-1',
	actor_label: 'ada@example.com',
	reason: null,
	run_id: null,
	created_at: '2026-11-24 10:00:00+00',
	changes: [],
	current: false,
	...rest,
});

const entries: HistoryEntry[] = [
	entry(3, {
		current: true,
		reason: 'Restored version 1',
		changes: [
			{
				part: null,
				field: 'name',
				kind: 'changed',
				before: 'Analyst',
				after: 'Researcher',
				lines: null,
			},
			{
				part: null,
				field: 'instructions',
				kind: 'changed',
				before: 'Find sources.\nBe brief.',
				after: 'Find sources.\nCite each one.',
				lines: [
					{ kind: 'same', text: 'Find sources.' },
					{ kind: 'removed', text: 'Be brief.' },
					{ kind: 'added', text: 'Cite each one.' },
				],
			},
		],
	}),
	entry(2, {
		source: 'system',
		actor_user_id: null,
		actor_label: null,
		changes: [
			{
				part: { kind: 'member', label: 'Writer' },
				field: 'allowed_tools',
				kind: 'changed',
				before: ['shell'],
				after: [],
				lines: null,
			},
		],
	}),
	entry(1),
];

test('lists versions newest first with who, why and what changed', async () => {
	await render(VersionHistory, {
		entries,
		can_restore: true,
		restore: vi.fn(),
	});

	const versions = page.getByRole('list', { name: 'Versions' });

	await expect
		.element(versions.getByRole('heading').first())
		.toHaveTextContent('Version 3');
	await expect.element(page.getByText('Current')).toBeVisible();
	await expect
		.element(page.getByText('Restored version 1'))
		.toBeVisible();
	await expect
		.element(page.getByText(/^ada@example\.com ·/).first())
		.toBeVisible();
	// A change nobody is named for is Werker's.
	await expect.element(page.getByText(/^Werker ·/)).toBeVisible();

	// The current version's changes are open: a field's two values, and
	// a long text line by line.
	await expect.element(page.getByText('Analyst')).toBeVisible();
	await expect.element(page.getByText('Researcher')).toBeVisible();
	await expect.element(page.getByText('Role')).toBeVisible();
	await expect
		.element(page.getByText('Be brief.'))
		.toHaveAttribute('class', expect.stringContaining('whitespace'));
	expect(
		document.querySelectorAll('[data-line="removed"]'),
	).toHaveLength(1);
	expect(
		document.querySelectorAll('[data-line="added"]'),
	).toHaveLength(1);

	// An earlier version's changes open on request.
	await page.getByRole('button', { name: '1 change' }).click();
	await expect.element(page.getByText(/^Writer ·/)).toBeVisible();
	await expect.element(page.getByText('shell')).toBeVisible();
	await expect
		.element(page.getByText(/^First version: nothing earlier/))
		.toBeVisible();
});

test('restores an earlier version only after it is confirmed', async () => {
	const restore = vi.fn().mockResolvedValue(undefined);

	await render(VersionHistory, {
		entries,
		can_restore: true,
		restore,
	});

	// The current version has nothing to go back to.
	await expect
		.element(page.getByRole('button', { name: 'Restore version 3' }))
		.not.toBeInTheDocument();

	await page
		.getByRole('button', { name: 'Restore version 1' })
		.click();
	await expect
		.element(
			page.getByRole('heading', { name: 'Restore version 1?' }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	expect(restore).not.toHaveBeenCalled();

	await page
		.getByRole('button', { name: 'Restore version 2' })
		.click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Restore' })
		.click();
	await vi.waitFor(() => expect(restore).toHaveBeenCalledWith(2));
});

test('shows why a restore was refused', async () => {
	const restore = vi
		.fn()
		.mockRejectedValue(new Error('This team has work in progress.'));

	await render(VersionHistory, {
		entries,
		can_restore: true,
		restore,
	});
	await page
		.getByRole('button', { name: 'Restore version 1' })
		.click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Restore' })
		.click();
	await expect
		.element(page.getByText('This team has work in progress.'))
		.toBeVisible();
});

test('without permission, and with no versions, there is nothing to restore', async () => {
	const screen = await render(VersionHistory, {
		entries,
		can_restore: false,
		restore: vi.fn(),
	});

	await expect
		.element(page.getByText('Version 1', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: /^Restore/ }))
		.not.toBeInTheDocument();

	await screen.rerender({ entries: [] });
	await expect
		.element(page.getByText(/^No versions yet/))
		.toBeVisible();
});
