/**
 * What the workflow picker shows and how it asks for it.
 *
 * The saved workflows are searched and paged where they are stored, so a
 * search finds a workflow on any page, not only the first. The ones the
 * factory already has are filtered out of what is offered.
 */
import type { ListQuery } from '@werkerai/domain';

/** A workflow as the picker offers it: its id and its name. */
export type Offerable = { id: string; name: string };

/** A workflow the factory already has, by the id it was attached by. */
export type Attached = { workflow_id: string };

/**
 * The query to ask for when the search box holds `search`. Typing
 * starts at the first page again, since the search is where it is
 * stored, not on the page being shown.
 */
export function picker_query(
	base: ListQuery,
	search: string,
): ListQuery {
	return { ...base, search, page: 0 };
}

/** The saved workflows offered, with the ones already attached left out. */
export function offered_workflows<Workflow extends Offerable>(
	saved: readonly Workflow[],
	attached: readonly Attached[],
): Workflow[] {
	const taken = new Set(attached.map((item) => item.workflow_id));

	return saved.filter((workflow) => !taken.has(workflow.id));
}
