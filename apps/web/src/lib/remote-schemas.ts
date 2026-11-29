import { step_decide_actions } from '@werkerai/domain';
import * as v from 'valibot';

/** A viewer's IANA time zone name, as the browser reports it. */
export const time_zone_schema = v.pipe(v.string(), v.maxLength(64));

/**
 * How many times a run had resumed when its question was shown, from a
 * hidden form field: digits only, as a whole number Postgres can hold.
 */
export const resumes_schema = v.pipe(
	v.string(),
	v.regex(/^\d+$/),
	v.transform(Number),
	v.integer(),
	v.minValue(0),
	v.maxValue(2147483647),
);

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
