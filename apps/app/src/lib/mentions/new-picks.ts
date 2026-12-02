import { picks_copy, starters_copy } from '#lib/messaging.js';
import type {
	MenuGroup,
	MenuOption,
} from '#lib/mentions/trigger-menu.js';
import type {
	CreationOutcome,
	PickedItem,
	PickedSchedule,
} from '@werkerai/domain';
import { mention_handle, schedule_problems } from '@werkerai/rules';

/**
 * What the `/new` composer's `@` and `/` menus offer, and what the
 * person has picked from them. The picks are sent with the form as
 * IDs; the server checks each against the workspace
 * (apps/site/src/content/docs/engineering/ui.md).
 */

/** A connected service; `search` marks one a mention only prefers. */
export type PickedConnection = PickedItem & {
	readonly search?: boolean;
};

/** What a workspace has that a description can mention. */
export type Mentionable = {
	readonly connections: readonly PickedConnection[];
	readonly agents: readonly PickedItem[];
	readonly workflows: readonly PickedItem[];
	readonly projects: readonly PickedItem[];
	/**
	 * Starters a team can be made from; empty when the role may not.
	 * `teams`: its teams' names, shown beside it when there are two or more.
	 */
	readonly starters: readonly (PickedItem & {
		readonly teams?: readonly string[];
	})[];
};

/** What one menu option stands for. */
export type PickAction =
	| { type: 'connection'; item: PickedConnection }
	| {
			type: 'agent' | 'workflow' | 'project' | 'starter';
			item: PickedItem;
	  }
	| { type: 'kind'; kind: CreationOutcome }
	| { type: 'now' }
	/** Opens the schedule picker; the schedule is set from there. */
	| { type: 'schedule' };

export type PickOption = MenuOption & { pick: PickAction };

/** What was picked, as the chips show it and the form sends it. */
export type Picks = {
	readonly connections: readonly PickedConnection[];
	readonly agents: readonly PickedItem[];
	readonly workflows: readonly PickedItem[];
	readonly project: PickedItem | null;
	/** The starter the team is made from; it implies a team. */
	readonly starter: PickedItem | null;
	readonly kind: CreationOutcome | null;
	readonly now: boolean;
	readonly schedule: PickedSchedule | null;
};

export const no_picks: Picks = {
	connections: [],
	agents: [],
	workflows: [],
	project: null,
	starter: null,
	kind: null,
	now: false,
	schedule: null,
};

const thing = (
	type: 'connection' | 'agent' | 'workflow' | 'project' | 'starter',
	item: PickedConnection,
	hint: string,
): PickOption => ({
	id: `${type}-${item.id}`,
	label: item.name,
	handle: mention_handle(item.name),
	hint,
	pick: { type, item },
});

/** The `@` menu's groups; a group the workspace has nothing for is left out. */
export function mention_groups(
	mentionable: Mentionable,
): MenuGroup<PickOption>[] {
	const { groups, hints } = picks_copy;

	return [
		{
			heading: groups.connections,
			options: mentionable.connections.map((item) =>
				thing(
					'connection',
					item,
					item.search ? hints.search : hints.connection,
				),
			),
		},
		{
			heading: groups.saved,
			options: [
				...mentionable.agents.map((item) =>
					thing('agent', item, hints.agent),
				),
				...mentionable.workflows.map((item) =>
					thing('workflow', item, hints.workflow),
				),
			],
		},
		{
			heading: starters_copy.pick_group,
			options: mentionable.starters.map((item) =>
				thing(
					'starter',
					{ id: item.id, name: item.name },
					(item.teams?.length ?? 0) > 1
						? (item.teams ?? []).join(' · ')
						: starters_copy.pick_hint,
				),
			),
		},
		{
			heading: groups.projects,
			options: mentionable.projects.map((item) =>
				thing('project', item, hints.project),
			),
		},
	].filter((group) => group.options.length > 0);
}

const command = (handle: string, hint: string, pick: PickAction) => ({
	id: `command-${handle}`,
	label: `/${handle}`,
	handle,
	hint,
	pick,
});

/** The `/` menu. */
export const command_groups: MenuGroup<PickOption>[] = [
	{
		heading: picks_copy.groups.commands,
		options: [
			command('agent', picks_copy.commands.agent, {
				type: 'kind',
				kind: 'agent',
			}),
			command('workflow', picks_copy.commands.workflow, {
				type: 'kind',
				kind: 'workflow',
			}),
			command('factory', picks_copy.commands.factory, {
				type: 'kind',
				kind: 'factory',
			}),
			command('now', picks_copy.commands.now, { type: 'now' }),
			command('schedule', picks_copy.commands.schedule, {
				type: 'schedule',
			}),
		],
	},
];

const added = <Item extends PickedItem>(
	items: readonly Item[],
	item: Item,
) =>
	items.some((had) => had.id === item.id) ? items : [...items, item];

/**
 * The picks with one more. A team takes no schedule, so picking
 * `/factory` or a starter drops the schedule; the server refuses the
 * other things a team cannot take, and says so.
 */
export function with_pick(picks: Picks, pick: PickAction): Picks {
	switch (pick.type) {
		case 'connection':
			return {
				...picks,
				connections: added(picks.connections, pick.item),
			};
		case 'agent':
			return { ...picks, agents: added(picks.agents, pick.item) };
		case 'workflow':
			return {
				...picks,
				workflows: added(picks.workflows, pick.item),
			};
		case 'project':
			// One project: the newest pick replaces the one before.
			return { ...picks, project: pick.item };
		case 'starter':
			// One starter, and it makes a team: no schedule.
			return { ...picks, starter: pick.item, schedule: null };
		case 'kind':
			return {
				...picks,
				kind: pick.kind,
				schedule: pick.kind === 'factory' ? null : picks.schedule,
			};
		case 'now':
			return { ...picks, now: true };
		case 'schedule':
			return picks;
	}
}

/**
 * The picks with a schedule; a team picked before becomes the
 * planner's choice, and a starter picked before is dropped.
 */
export function with_schedule(
	picks: Picks,
	schedule: PickedSchedule,
): Picks {
	return {
		...picks,
		schedule,
		kind: picks.kind === 'factory' ? null : picks.kind,
		starter: null,
	};
}

export type Chip = { key: string; label: string };

/** One chip for each thing picked, in the order the menus list them. */
export function picked_chips(picks: Picks): Chip[] {
	const { chips } = picks_copy;

	return [
		...picks.connections.map((item) => ({
			key: `connection-${item.id}`,
			label: item.search
				? chips.search(item.name)
				: chips.connection(item.name),
		})),
		...picks.agents.map((item) => ({
			key: `agent-${item.id}`,
			label: chips.agent(item.name),
		})),
		...picks.workflows.map((item) => ({
			key: `workflow-${item.id}`,
			label: chips.workflow(item.name),
		})),
		...(picks.project
			? [{ key: 'project', label: chips.project(picks.project.name) }]
			: []),
		...(picks.starter
			? [
					{
						key: 'starter',
						label: starters_copy.pick_chip(picks.starter.name),
					},
				]
			: []),
		...(picks.kind
			? [{ key: 'kind', label: chips.kind(picks.kind) }]
			: []),
		...(picks.now ? [{ key: 'now', label: chips.now }] : []),
		...(picks.schedule
			? [{ key: 'schedule', label: chips.schedule(picks.schedule) }]
			: []),
	];
}

/**
 * The `@` handles of what was picked, which the text box shows as
 * badges. A handle typed without picking it from the menu is not a
 * pick, so it gets none.
 */
export function picked_handles(picks: Picks): string[] {
	return [
		...picks.connections,
		...picks.agents,
		...picks.workflows,
		...(picks.project ? [picks.project] : []),
		...(picks.starter ? [picks.starter] : []),
	].map((item) => mention_handle(item.name));
}

/** The picks without the thing a chip stands for. */
export function without_chip(picks: Picks, key: string): Picks {
	const kept = <Item extends PickedItem>(
		type: string,
		items: readonly Item[],
	) => items.filter((item) => `${type}-${item.id}` !== key);

	return {
		connections: kept('connection', picks.connections),
		agents: kept('agent', picks.agents),
		workflows: kept('workflow', picks.workflows),
		project: key === 'project' ? null : picks.project,
		starter: key === 'starter' ? null : picks.starter,
		kind: key === 'kind' ? null : picks.kind,
		now: key === 'now' ? false : picks.now,
		schedule: key === 'schedule' ? null : picks.schedule,
	};
}

/** A schedule as the form's one field: `every:hour:minute:weekday`. */
export const schedule_field = (schedule: PickedSchedule) =>
	`${schedule.every}:${schedule.hour}:${schedule.minute}:${schedule.weekday}`;

export const schedule_field_pattern =
	/^(hour|day|week):(\d{1,2}):(\d{1,2}):(\d)$/;

/** The schedule a form field holds; undefined when it holds none. */
export function field_schedule(
	field: string | undefined,
): PickedSchedule | undefined {
	const match = schedule_field_pattern.exec(field ?? '');

	if (!match) return undefined;

	const [, every, hour, minute, weekday] = match;

	if (every !== 'hour' && every !== 'day' && every !== 'week')
		return undefined;

	const schedule = {
		every,
		hour: Number(hour),
		minute: Number(minute),
		weekday: Number(weekday),
	} as const;

	// The rules' ranges: the pattern alone lets hour 99 through.
	return schedule_problems({ ...schedule, time_zone: 'UTC' }).length
		? undefined
		: schedule;
}
