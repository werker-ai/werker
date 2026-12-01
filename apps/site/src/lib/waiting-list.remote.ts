import { waiting_list_copy } from '#lib/messaging.ts';
import {
	confirm_waiting_list,
	join_waiting_list,
} from '#lib/server/waiting-list.ts';
import { interests, type JoinResult } from '#lib/waiting-list.ts';
import { command, form } from '$app/server';
import {
	email_address_length,
	is_email_address,
} from '@werkerai/rules';
import * as v from 'valibot';

/** Asks to join the waiting list. */
export const join = form(
	v.object({
		email: v.pipe(
			v.string(),
			v.maxLength(email_address_length),
			v.check(is_email_address, waiting_list_copy.results.invalid),
		),
		interest: v.picklist(interests),
		// Hidden from people: only a program filling in every field sets it.
		website: v.optional(v.pipe(v.string(), v.maxLength(300)), ''),
	}),
	async ({ email, interest, website }): Promise<JoinResult> =>
		website ? 'joined' : join_waiting_list(email, interest),
);

/** Confirms the interest an emailed link is for. */
export const confirm = command(
	v.pipe(v.string(), v.maxLength(1000)),
	(token) => confirm_waiting_list(token),
);
