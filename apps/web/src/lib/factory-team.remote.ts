import { get_factory } from '#lib/factories.remote.js';
import { audit, short } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { command } from '$app/server';
import { set_up_team as core_set_up_team } from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));

/**
 * Sets up a factory's team again from its brief. `brief`, when given,
 * replaces the factory's description first. Refused while the team is
 * working; a setup already under way is left to finish.
 */
export const set_up_team = command(
	v.object({ factory_id: id, brief: v.optional(v.string()) }),
	async ({ factory_id, brief }) => {
		const membership = membership_for('update:agent');

		const queued = found(
			await checked(() =>
				core_set_up_team(
					db,
					membership.tenant_id,
					factory_id,
					{ brief },
					author(),
				),
			),
		);

		if (queued.queued)
			await audit(membership.tenant_id, {
				action: 'factory.team_setup_queued',
				message: `Asked for the team of ${queued.factory_name} to be set up from its brief.`,
				entities: [
					{
						type: 'factory',
						id: factory_id,
						label: queued.factory_name,
						role: 'primary',
					},
					{
						type: 'run',
						id: queued.run_id,
						label: short(queued.run_id),
						role: 'related',
					},
				],
				data: { from: 'team', brief_given: brief !== undefined },
			});

		await get_factory(factory_id).refresh();
	},
);
