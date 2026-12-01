import type { AuditEntity } from '@werkerai/domain';
import * as v from 'valibot';
import { short } from '../audit.ts';
import {
	delete_schedule,
	get_schedule,
	save_schedule,
} from '../schedules.ts';
import {
	define_operation,
	found,
	type OperationContext,
} from './define.ts';
import {
	schedule_target_schema,
	text_schema,
	time_zone_schema,
} from './schemas.ts';

type Target = v.InferOutput<typeof schedule_target_schema>;

const is_workflow_target = (
	target: Target,
): target is { workflow_id: string } => 'workflow_id' in target;

/** Schedules follow the saved item: viewing and changing it. */
const require_for = (
	context: OperationContext,
	target: Target,
	action: 'view' | 'update',
) =>
	context.require(
		is_workflow_target(target)
			? `${action}:workflow`
			: `${action}:agent`,
	);

/** A schedule as an audit entity, when it had one. */
const schedule_entities = (id: string | undefined): AuditEntity[] =>
	id
		? [{ type: 'schedule', id, label: short(id), role: 'primary' }]
		: [];

/** The workflow or agent a schedule belongs to, as an audit entity. */
const schedule_owner = (target: Target): AuditEntity =>
	is_workflow_target(target)
		? {
				type: 'workflow',
				id: target.workflow_id,
				label: short(target.workflow_id),
			}
		: {
				type: 'agent',
				id: target.agent_id,
				label: short(target.agent_id),
			};

export const schedules_get = define_operation({
	name: 'schedules.get',
	kind: 'read',
	summary:
		'When a saved workflow or agent runs by itself; null when it does not.',
	input: schedule_target_schema,
	run: async (context, target) => {
		require_for(context, target, 'view');

		return get_schedule(context.db, context.workspace_id, target);
	},
});

export const schedules_save = define_operation({
	name: 'schedules.save',
	kind: 'write',
	summary: 'Sets when a saved workflow or agent runs by itself.',
	input: v.object({
		target: schedule_target_schema,
		model_id: text_schema,
		every: v.picklist(['hour', 'day', 'week']),
		minute: v.number(),
		hour: v.number(),
		weekday: v.number(),
		time_zone: time_zone_schema,
		enabled: v.boolean(),
	}),
	run: async (context, { target, ...schedule }) => {
		require_for(context, target, 'update');

		const saved = found(
			await save_schedule(
				context.db,
				context.workspace_id,
				target,
				schedule,
			),
		);

		const owner = schedule_owner(target);

		await context.audit({
			action: 'schedule.saved',
			message: `${schedule.enabled ? 'Set' : 'Paused'} the schedule of ${owner.type} ${owner.label}.`,
			entities: [...schedule_entities(saved.id), owner],
			data: {
				every: schedule.every,
				minute: schedule.minute,
				hour: schedule.hour,
				weekday: schedule.weekday,
				time_zone: schedule.time_zone,
				enabled: schedule.enabled,
				model_id: schedule.model_id,
			},
		});

		return saved;
	},
});

export const schedules_delete = define_operation({
	name: 'schedules.delete',
	kind: 'write',
	summary:
		'Removes a schedule; the workflow or agent then runs only by hand.',
	input: schedule_target_schema,
	run: async (context, target) => {
		require_for(context, target, 'update');

		const { db, workspace_id } = context;
		const existing = await get_schedule(db, workspace_id, target);
		const deleted = await delete_schedule(db, workspace_id, target);

		if (deleted) {
			const owner = schedule_owner(target);

			await context.audit({
				action: 'schedule.deleted',
				message: `Removed the schedule of ${owner.type} ${owner.label}.`,
				entities: [...schedule_entities(existing?.id), owner],
			});
		}

		return { deleted };
	},
});
