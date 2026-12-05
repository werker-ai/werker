import { expect, test } from 'vitest';
import { offered_workflows, picker_query } from './attachable.js';

const base = {
	search: '',
	filters: {},
	sort: null,
	page: 3,
	page_size: 50,
} as const;

test('searching starts at the first page again', () => {
	const next = picker_query(base, 'Workflow 60');

	expect(next.search).toBe('Workflow 60');
	expect(next.page).toBe(0);
});

test('the workflows already attached are left out of what is offered', () => {
	const saved = [
		{ id: 'a', name: 'Review' },
		{ id: 'b', name: 'Publish' },
	];

	expect(offered_workflows(saved, [{ workflow_id: 'a' }])).toEqual([
		{ id: 'b', name: 'Publish' },
	]);
});

test('a workflow on a later page is offered when the search finds it', () => {
	// Page one (the first 50) is already attached; the search reaches
	// the one on the next page, which is then offered.
	const first_page_attached = Array.from(
		{ length: 50 },
		(_, index) => ({
			workflow_id: `w${index}`,
		}),
	);

	const saved = [{ id: 'w60', name: 'Workflow 60' }];

	expect(offered_workflows(saved, first_page_attached)).toEqual([
		{ id: 'w60', name: 'Workflow 60' },
	]);
});

test('when every match is already attached, nothing is offered', () => {
	expect(
		offered_workflows(
			[{ id: 'a', name: 'Review' }],
			[{ workflow_id: 'a' }],
		),
	).toEqual([]);
});
