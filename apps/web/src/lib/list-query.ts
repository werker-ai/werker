import { list_page_sizes } from '@werkerai/domain';
import * as v from 'valibot';

/**
 * What a paged list is asked for (ListQuery), as a remote function
 * takes it. Column keys are only looked up among the ones the list
 * has; an unknown key filters and sorts nothing.
 */
export const list_query_schema = v.object({
	search: v.pipe(v.string(), v.maxLength(200)),
	filters: v.record(
		v.pipe(v.string(), v.maxLength(64)),
		v.pipe(
			v.array(v.pipe(v.string(), v.maxLength(200))),
			v.maxLength(100),
		),
	),
	sort: v.nullable(
		v.object({
			key: v.pipe(v.string(), v.maxLength(64)),
			direction: v.picklist(['ascending', 'descending']),
		}),
	),
	page: v.pipe(v.number(), v.integer(), v.minValue(0)),
	page_size: v.picklist(list_page_sizes),
});
