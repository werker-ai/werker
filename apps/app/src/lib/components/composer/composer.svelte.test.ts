import { no_picks } from '#lib/mentions/new-picks.js';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import Fixture from './composer.test-fixture.svelte';

const mocks = vi.hoisted(() => ({ submitted: vi.fn() }));

vi.mock('#lib/remote/runs.remote.js', async () => {
	const { fake_queue_run } =
		await import('./form.test-fixture.svelte.ts');

	return { queue_run: fake_queue_run(mocks.submitted) };
});

beforeEach(() => {
	mocks.submitted.mockClear();
});

const mentionable = {
	connections: [
		{ id: 'c-tavily', name: 'Tavily', search: true },
		{ id: 'c-github', name: 'GitHub', search: false },
	],
	agents: [{ id: 'a-links', name: 'Link Checker' }],
	workflows: [{ id: 'w-report', name: 'Weekly report' }],
	projects: [
		{ id: 'p-todo', name: 'todo app' },
		{ id: 'p-notes', name: 'notes' },
	],
	starters: [],
};

const box = () =>
	page.getByRole('textbox', { name: 'Describe the work.' });

async function composer() {
	await render(
		Fixture,
		{ mentionable },
		{ wrapper: Tooltip.Provider },
	);
	// One form serves every test: start each with an empty box.
	await box().fill('');
	await box().click();

	return mocks.submitted;
}

test('@ opens a grouped menu of what the workspace has, on a combobox', async () => {
	await composer();
	await userEvent.keyboard('add tags to @');

	const menu = page.getByRole('listbox', { name: 'Things to use' });

	await expect.element(menu).toBeVisible();
	await expect
		.element(page.getByRole('group', { name: 'Connections' }))
		.toBeVisible();
	await expect
		.element(
			page.getByRole('group', { name: 'Agents and workflows' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('group', { name: 'Projects' }))
		.toBeVisible();
	expect(page.getByRole('option').all()).toHaveLength(6);

	// While it is open the text box is a combobox that points at the
	// highlighted option.
	const combobox = page.getByRole('combobox', {
		name: 'Describe the work.',
	});

	const first = page.getByRole('option', { name: /Tavily/ });

	await expect
		.element(combobox)
		.toHaveAttribute('aria-expanded', 'true');
	await expect
		.element(first)
		.toHaveAttribute('aria-selected', 'true');
	await expect
		.element(combobox)
		.toHaveAttribute(
			'aria-activedescendant',
			first.element().getAttribute('id') ?? 'missing',
		);
});

test('typing filters, the arrows move, and Enter picks without sending', async () => {
	const submitted = await composer();

	await userEvent.keyboard('add tags to @t');
	// What starts with t comes first in its group; GitHub only has one.
	await expect
		.element(page.getByRole('option', { name: /Tavily/ }))
		.toHaveAttribute('aria-selected', 'true');
	await expect
		.element(page.getByRole('option', { name: /GitHub/ }))
		.toBeVisible();
	await userEvent.keyboard('{Backspace}n');
	expect(page.getByRole('option').all()).toHaveLength(2);
	await expect
		.element(page.getByRole('option', { name: /Link Checker/ }))
		.toHaveAttribute('aria-selected', 'true');
	await userEvent.keyboard('{ArrowDown}');
	await expect
		.element(page.getByRole('option', { name: /notes/ }))
		.toHaveAttribute('aria-selected', 'true');
	// The arrows wrap round.
	await userEvent.keyboard('{ArrowDown}');
	await expect
		.element(page.getByRole('option', { name: /Link Checker/ }))
		.toHaveAttribute('aria-selected', 'true');
	await userEvent.keyboard('{Backspace}to');
	expect(page.getByRole('option').all()).toHaveLength(1);
	await userEvent.keyboard('{Enter}');

	// Picked: the menu is gone, the mention is in the sentence, a chip
	// says what it means, and nothing was sent.
	await expect
		.element(page.getByRole('listbox'))
		.not.toBeInTheDocument();
	await expect.element(box()).toHaveValue('add tags to @todo-app ');
	await expect
		.element(page.getByText('Work in todo app'))
		.toBeVisible();
	expect(submitted).not.toHaveBeenCalled();

	// Closed, Enter sends: the pick goes as a field of its own.
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				description: 'add tags to @todo-app ',
				project_id: 'p-todo',
			}),
		),
	);
});

test('Tab picks too, and several things can be picked', async () => {
	const submitted = await composer();

	await userEvent.keyboard('@git{Tab}and @tav{Tab}do it{Enter}');
	await expect.element(page.getByText('Use GitHub')).toBeVisible();
	await expect
		.element(page.getByText('Prefer Tavily for search'))
		.toBeVisible();
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				description: '@github and @tavily do it',
				'connection_ids[0]': 'c-github',
				'connection_ids[1]': 'c-tavily',
			}),
		),
	);
});

test('a picked mention shows as a badge behind its text; a typed one does not', async () => {
	await composer();
	await userEvent.keyboard('@git{Tab}and @tavily too');

	const badges = document.querySelectorAll(
		'[data-slot="mention-mirror"] [data-mention]',
	);

	expect([...badges].map((badge) => badge.textContent)).toEqual([
		'@github',
	]);
	// The layer behind is hidden from screen readers; the text box is
	// what they read.
	expect(
		document
			.querySelector('[data-slot="mention-mirror"]')
			?.getAttribute('aria-hidden'),
	).toBe('true');
});

test('Escape closes the menu, leaves what was typed, and Enter then sends', async () => {
	const submitted = await composer();

	await userEvent.keyboard('ask @tav');
	await expect.element(page.getByRole('listbox')).toBeVisible();
	await userEvent.keyboard('{Escape}');
	await expect
		.element(page.getByRole('listbox'))
		.not.toBeInTheDocument();
	await expect.element(box()).toHaveValue('ask @tav');
	// It stays closed while the same word is typed further.
	await userEvent.keyboard('i');
	await expect
		.element(page.getByRole('listbox'))
		.not.toBeInTheDocument();
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith({
			description: 'ask @tavi',
			model_id: 'model',
			time_zone: expect.any(String),
		}),
	);
});

test('/ at the start opens the commands; a picked one is consumed', async () => {
	const submitted = await composer();

	await userEvent.keyboard('/');

	const menu = page.getByRole('listbox', { name: 'Commands' });

	await expect.element(menu).toBeVisible();
	expect(page.getByRole('option').all()).toHaveLength(5);
	await userEvent.keyboard('no');
	expect(page.getByRole('option').all()).toHaveLength(1);
	await userEvent.keyboard('{Enter}');
	await expect.element(box()).toHaveValue('');
	await expect
		.element(page.getByText('Start now, no questions'))
		.toBeVisible();

	await userEvent.keyboard('/age{Enter}count the files{Enter}');
	await expect.element(page.getByText('Make an agent')).toBeVisible();
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				description: 'count the files',
				now: 'on',
				kind: 'agent',
			}),
		),
	);
});

test('a / that is not at the start, or an unknown command, is plain text', async () => {
	const submitted = await composer();

	await userEvent.keyboard('see docs/');
	await expect
		.element(page.getByRole('listbox'))
		.not.toBeInTheDocument();
	await box().fill('');
	await userEvent.keyboard('/unknown thing{Enter}');
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ description: '/unknown thing' }),
		),
	);
	expect(submitted.mock.calls[0]?.[0]).not.toHaveProperty('kind');
});

test('/schedule opens a picker and the choice becomes a chip and a field', async () => {
	const submitted = await composer();

	await userEvent.keyboard('/sched{Enter}');

	const picker = page.getByRole('group', { name: 'When it repeats' });

	await expect.element(picker).toBeVisible();
	// Enter in the picker sets the schedule; it does not send.
	await picker.getByLabelText('At').fill('07:30');
	await userEvent.keyboard('{Enter}');
	await expect.element(picker).not.toBeInTheDocument();
	await expect
		.element(page.getByText('Every day at 07:30'))
		.toBeVisible();
	expect(submitted).not.toHaveBeenCalled();
	await expect.element(box()).toHaveFocus();

	await userEvent.keyboard('summarise the tickets{Enter}');
	await vi.waitFor(() =>
		expect(submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				description: 'summarise the tickets',
				schedule: 'day:7:30:1',
			}),
		),
	);
});

test('a chip can be removed, and its field goes with it', async () => {
	const submitted = await composer();

	await userEvent.keyboard('/workf{Enter}@week{Enter}');
	await expect
		.element(page.getByText('Make a workflow'))
		.toBeVisible();
	await page
		.getByRole('button', { name: 'Remove: Make a workflow' })
		.click();
	await expect
		.element(page.getByText('Make a workflow'))
		.not.toBeInTheDocument();
	await expect.element(box()).toHaveFocus();
	await userEvent.keyboard('again{Enter}');
	await vi.waitFor(() => expect(submitted).toHaveBeenCalledOnce());
	expect(submitted.mock.calls[0]?.[0]).toEqual(
		expect.objectContaining({ 'workflow_ids[0]': 'w-report' }),
	);
	expect(submitted.mock.calls[0]?.[0]).not.toHaveProperty('kind');
});

test('an option can be picked with the pointer, and focus stays in the box', async () => {
	await composer();
	await userEvent.keyboard('@');
	await page.getByRole('option', { name: /Link Checker/ }).click();
	await expect.element(box()).toHaveValue('@link-checker ');
	await expect.element(box()).toHaveFocus();
	await expect
		.element(page.getByText('Reuse agent Link Checker'))
		.toBeVisible();
});

test('Enter during IME composition neither picks nor sends', async () => {
	const submitted = await composer();

	await userEvent.keyboard('@tav');
	page
		.getByRole('combobox')
		.element()
		.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'Enter',
				isComposing: true,
				bubbles: true,
				cancelable: true,
			}),
		);
	await expect.element(page.getByRole('listbox')).toBeVisible();
	await expect
		.element(page.getByRole('combobox'))
		.toHaveValue('@tav');
	expect(submitted).not.toHaveBeenCalled();
});

test('a starter is picked from @, shows as a chip and goes as its field', async () => {
	const briefing = { id: 's-briefing', name: 'Briefing team' };

	await render(
		Fixture,
		{
			mentionable: { ...mentionable, starters: [briefing] },
		},
		{ wrapper: Tooltip.Provider },
	);
	await box().fill('');
	await box().click();
	await userEvent.keyboard('weekly news from @brief');
	await expect
		.element(page.getByRole('group', { name: 'Starters' }))
		.toBeVisible();
	await userEvent.keyboard('{Enter}');
	await expect
		.element(page.getByText('Team from starter Briefing team'))
		.toBeVisible();
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(mocks.submitted).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ starter_id: 's-briefing' }),
		),
	);
});

test('a starter picked before the page opens is already a chip', async () => {
	const briefing = { id: 's-briefing', name: 'Briefing team' };

	await render(
		Fixture,
		{
			mentionable: { ...mentionable, starters: [briefing] },
			picked: { ...no_picks, starter: briefing },
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Team from starter Briefing team'))
		.toBeVisible();
});

/** Fires `type` on `target` with files, as a paste or a drop does. */
function with_files(
	target: Element,
	type: 'paste' | 'drop',
	files: File[],
	text = '',
) {
	const data = new DataTransfer();

	for (const file of files) data.items.add(file);

	if (text) data.setData('text/plain', text);

	const event =
		type === 'paste'
			? new ClipboardEvent('paste', {
					clipboardData: data,
					bubbles: true,
					cancelable: true,
				})
			: new DragEvent('drop', {
					dataTransfer: data,
					bubbles: true,
					cancelable: true,
				});

	target.dispatchEvent(event);
}

const attached = () =>
	page.getByRole('list', { name: 'Attached files' });

const start = () => page.getByRole('button', { name: 'Start' });

async function attaching(count = 2) {
	await render(
		Fixture,
		{ mentionable, attachment_limits: { count, file_mb: 1 } },
		{ wrapper: Tooltip.Provider },
	);
	await box().fill('Sum these');
}

test('without limits there is nothing to attach with', async () => {
	await composer();

	await expect
		.element(page.getByRole('button', { name: 'Attach files' }))
		.not.toBeInTheDocument();
});

test('a long paste becomes a file, and is sent with the form', async () => {
	await attaching();
	with_files(box().element(), 'paste', [], 'x'.repeat(4001));

	await expect
		.element(attached().getByText('pasted.txt'))
		.toBeVisible();
	await expect.element(box()).toHaveValue('Sum these');

	await start().click();

	const sent = mocks.submitted.mock.lastCall?.[0];

	const file = sent?.attachments;

	expect(file instanceof File && file.name).toBe('pasted.txt');
});

test('too many files stop sending until one is removed', async () => {
	await attaching(1);

	const form = box().element().closest('form')!;

	with_files(form, 'drop', [
		new File(['1,2'], 'a.csv', { type: 'text/csv' }),
		new File(['hi'], 'b.txt', { type: 'text/plain' }),
	]);

	await expect
		.element(page.getByText('Attach at most 1 files.'))
		.toBeVisible();
	await expect.element(start()).toBeDisabled();

	await page.getByRole('button', { name: 'Remove b.txt' }).click();

	await expect
		.element(attached().getByText('b.txt'))
		.not.toBeInTheDocument();
	await expect.element(start()).toBeEnabled();
});

test('dragging files over the page shows where they go', async () => {
	await attaching(5);

	const drag = (type: string) => {
		const data = new DataTransfer();

		data.items.add(
			new File(['%PDF'], 'report.pdf', { type: 'application/pdf' }),
		);
		document.body.dispatchEvent(
			new DragEvent(type, {
				dataTransfer: data,
				bubbles: true,
				cancelable: true,
			}),
		);
	};

	drag('dragenter');

	const overlay = page.getByText('Drop files to attach them');

	await expect.element(overlay).toBeVisible();
	await expect
		.element(
			page.getByText('Up to 5 files, 1 MB each.', { exact: false }),
		)
		.toBeVisible();

	drag('drop');

	await expect.element(overlay).not.toBeInTheDocument();
	await expect
		.element(attached().getByText('report.pdf'))
		.toBeVisible();
});
