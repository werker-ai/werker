import {
	default_page_size,
	list_page_sizes,
	step_decide_actions,
} from '@werkerai/domain';
import * as v from 'valibot';

export const id_schema = v.pipe(v.string(), v.uuid());

/** Text that has to say something. */
export const text_schema = v.pipe(v.string(), v.minLength(1));

/** As `text_schema`, without the space around it. */
export const name_schema = v.pipe(
	v.string(),
	v.trim(),
	v.minLength(1),
);

/** A viewer's IANA time zone name, as the browser reports it. */
export const time_zone_schema = v.pipe(v.string(), v.maxLength(64));

/**
 * How many times a run had resumed when its question was shown, as a
 * whole number Postgres can hold.
 */
export const resumes_schema = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(0),
	v.maxValue(2147483647),
);

/** A schedule belongs to one saved workflow or one saved agent. */
export const schedule_target_schema = v.union([
	v.object({ workflow_id: v.string() }),
	v.object({ agent_id: v.string() }),
]);

/** A workflow step as the builder saves it. */
export const workflow_step_schema = v.object({
	name: v.string(),
	agent_id: v.string(),
	instructions: v.string(),
	for_each: v.nullable(v.number()),
	decide: v.nullable(
		v.object({
			question: v.string(),
			if_true: v.string(),
			if_false: v.string(),
			on_yes: v.picklist(step_decide_actions),
			on_no: v.picklist(step_decide_actions),
		}),
	),
});

/**
 * What a paged list is asked for (ListQuery). Column keys are only
 * looked up among the ones the list has; an unknown key filters and
 * sorts nothing.
 */
export const list_query_schema = v.object({
	search: v.optional(v.pipe(v.string(), v.maxLength(200)), ''),
	filters: v.optional(
		v.record(
			v.pipe(v.string(), v.maxLength(64)),
			v.pipe(
				v.array(v.pipe(v.string(), v.maxLength(200))),
				v.maxLength(100),
			),
		),
		{},
	),
	sort: v.optional(
		v.nullable(
			v.object({
				key: v.pipe(v.string(), v.maxLength(64)),
				direction: v.picklist(['ascending', 'descending']),
			}),
		),
		null,
	),
	page: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)), 0),
	page_size: v.optional(
		v.picklist(list_page_sizes),
		default_page_size,
	),
});
