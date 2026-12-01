import type { Board, BoardMember } from '#lib/factory/board/types.js';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import BoardView from './board.svelte';

const fields = {
	instructions: 'Work.',
	responsibilities: 'Things.',
	model_id: 'openai/luna',
	allowed_tools: [],
};

const member = (
	name: string,
	role: BoardMember['role'],
	team: string | null,
): BoardMember => ({
	...fields,
	key: name,
	agent_id: null,
	name,
	role,
	team,
});

const one_team: Board = {
	teams: [{ key: 'a', id: null, name: 'Team', purpose: '' }],
	members: [
		member('Chief', 'lead', null),
		member('Writer', 'member', 'a'),
	],
};

const two_teams = (backend: string[] = ['Coder']): Board => ({
	teams: [
		{ key: 'a', id: null, name: 'Frontend', purpose: 'Pages' },
		{ key: 'b', id: null, name: 'Backend', purpose: 'API' },
	],
	members: [
		member('Chief', 'lead', null),
		member('Frontend Lead', 'team_lead', 'a'),
		member('Writer', 'member', 'a'),
		member('Backend Lead', 'team_lead', 'b'),
		...backend.map((name) => member(name, 'member', 'b')),
	],
});

function board_with(board: Board) {
	const change = vi.fn(async (_next: Board, _reason: string) => {});

	const props = {
		board,
		kind: 'starter' as const,
		models: [{ id: 'openai/luna', label: 'Luna', adapter: 'openai' }],
		presets: {
			lead: { ...fields, name: 'Lead' },
			member: { ...fields, name: 'Specialist' },
		},
		editable: true,
		change,
	};

	return { change, props };
}

const shape = (board: Board) =>
	board.members.map(
		(each) => `${each.role}:${each.name}@${each.team ?? '-'}`,
	);

test('adding a second team gives both teams a lead and shows its column', async () => {
	const { change, props } = board_with(one_team);

	const view = await render(BoardView, props, {
		wrapper: Tooltip.Provider,
	});

	await page.getByRole('button', { name: 'Add team' }).click();
	await page.getByRole('textbox', { name: 'Team name' }).fill('QA');
	await page
		.getByRole('button', { name: 'Add', exact: true })
		.click();

	expect(change).toHaveBeenCalledOnce();

	const [next, reason] = change.mock.calls[0]!;

	expect(reason).toBe('Added team QA');
	expect(shape(next).map((each) => each.split('@')[0])).toEqual([
		'lead:Chief',
		'team_lead:Team Lead',
		'member:Writer',
		'team_lead:QA Lead',
	]);

	await view.rerender({ ...props, board: next });

	const qa = page.getByRole('region', { name: 'QA team' });

	await expect.element(qa.getByText('QA Lead')).toBeVisible();
	await expect
		.element(page.getByText('Head', { exact: true }))
		.toBeVisible();
});

test('at four teams Add team is disabled and says why', async () => {
	const board = two_teams();

	board.teams.push(
		{ key: 'c', id: null, name: 'QA', purpose: '' },
		{ key: 'd', id: null, name: 'Data', purpose: '' },
	);
	board.members.push(
		member('QA Lead', 'team_lead', 'c'),
		member('Data Lead', 'team_lead', 'd'),
	);
	await render(BoardView, board_with(board).props, {
		wrapper: Tooltip.Provider,
	});

	await expect
		.element(page.getByRole('button', { name: 'Add team' }))
		.toBeDisabled();
	await expect
		.element(
			page.getByText('A factory has at most 4 teams.', {
				exact: false,
			}),
		)
		.toBeVisible();
});

test('a member moves to the next team with the keyboard', async () => {
	const { change, props } = board_with(two_teams());

	await render(BoardView, props, { wrapper: Tooltip.Provider });
	// SAFETY: the handle is a <button>, an HTMLElement.
	(
		page
			.getByRole('button', { name: 'Move Writer' })
			.element() as HTMLElement
	).focus();
	await userEvent.keyboard(' ');
	await expect
		.element(
			page.getByText('Picked up Writer in Frontend', {
				exact: false,
			}),
		)
		.toBeInTheDocument();
	await userEvent.keyboard('{ArrowRight}');
	await userEvent.keyboard(' ');

	expect(change).toHaveBeenCalledOnce();

	const [next, reason] = change.mock.calls[0]!;

	expect(reason).toBe('Moved Writer to Backend');
	expect(shape(next)).toContain('member:Writer@b');
});

test('a member dragged by its handle to another team moves there', async () => {
	const { change, props } = board_with(two_teams());

	await render(BoardView, props, { wrapper: Tooltip.Provider });

	// The board uses HTML drag and drop. A mouse drag from the test
	// runner does not start one inside its frame, so the drag's own
	// events are sent, over the middle of the Backend column.
	const handle = page
		.getByRole('button', { name: 'Move Writer' })
		.element();

	const column = page
		.getByRole('region', { name: 'Backend team' })
		.element();

	const box = column.getBoundingClientRect();
	const data = new DataTransfer();

	const drag = (target: Element, type: string) =>
		target.dispatchEvent(
			new DragEvent(type, {
				bubbles: true,
				cancelable: true,
				dataTransfer: data,
				clientX: box.left + box.width / 2,
				clientY: box.top + box.height / 2,
			}),
		);

	drag(handle, 'dragstart');
	drag(column, 'dragover');
	drag(column, 'drop');
	drag(handle, 'dragend');

	await expect.poll(() => change.mock.calls.length).toBe(1);

	const [next, reason] = change.mock.calls[0]!;

	expect(reason).toBe('Moved Writer to Backend');
	expect(shape(next)).toContain('member:Writer@b');
});

test('Move to team in a member’s menu', async () => {
	const { change, props } = board_with(two_teams());

	await render(BoardView, props, { wrapper: Tooltip.Provider });
	await page.getByRole('button', { name: 'More for Writer' }).click();
	await page.getByRole('menuitem', { name: 'Move to team' }).click();
	await page.getByRole('menuitem', { name: 'Backend' }).click();

	const [next, reason] = change.mock.calls[0]!;

	expect(reason).toBe('Moved Writer to Backend');
	expect(shape(next)).toContain('member:Writer@b');
});

test('a full team takes no one: Add member is disabled and a move is refused', async () => {
	const { change, props } = board_with(
		two_teams(['A1', 'B2', 'C3', 'D4']),
	);

	await render(BoardView, props, { wrapper: Tooltip.Provider });

	const backend = page.getByRole('region', { name: 'Backend team' });

	await expect
		.element(backend.getByRole('button', { name: 'Add member' }))
		.toBeDisabled();
	await expect
		.element(
			backend.getByText('Backend has 4 members besides its lead', {
				exact: false,
			}),
		)
		.toBeVisible();

	// SAFETY: the handle is a <button>, an HTMLElement.
	(
		page
			.getByRole('button', { name: 'Move Writer' })
			.element() as HTMLElement
	).focus();
	await userEvent.keyboard(' {ArrowRight} ');

	await expect
		.element(page.getByText('Backend is full.'))
		.toBeInTheDocument();
	expect(change).not.toHaveBeenCalled();
});
