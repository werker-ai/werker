import {
	get_factory as db_get_factory,
	get_run_factory as db_get_run_factory,
	list_factories as db_list_factories,
	rename_factory as db_rename_factory,
	update_factory_member as db_update_factory_member,
	delete_factory_preset,
	insert_factory,
	list_factory_presets,
	update_factory_settings,
	upsert_factory_preset,
	type Db,
} from '@werkerai/db';
import {
	factory_preset,
	type ChangeAuthor,
	type FactoryInput,
	type FactoryPreset,
	type TenantModels,
} from '@werkerai/domain';
import {
	conversation_prompt_limit,
	factory_text_limits,
	team_plan_problems,
} from '@werkerai/rules';
import * as v from 'valibot';
import {
	list_tenant_models,
	model_connection,
	run_model_connection,
} from './connections.ts';
import { starter_team, with_reason } from './factory-starters.ts';
import { is_id } from './ids.ts';
import { wakes } from './wakes.ts';

/** What the apps ask for when a factory is created. */
export type FactoryRequest = {
	name: string;
	description: string;
	/** The team spelled out. Unused when `starter_id` is given. */
	members?: FactoryInput['members'];
	/** Start from this starter's team and room settings instead. */
	starter_id?: string | undefined;
	/** With a starter: one model for the whole team, not each member's. */
	model_id?: string | undefined;
};

type Team = Pick<
	FactoryInput,
	'members' | 'settings' | 'starter_id' | 'teams'
>;

/**
 * The team a new factory is saved with. This is the one place the
 * member list is decided before `insert_factory` writes it: from a
 * starter, resolved against the tenant's models and tools, or as the
 * caller spelled it out. It is saved as it is; a caller that wants it
 * fitted to the description queues that afterwards
 * (`fit_factory_team`).
 */
async function resolve_team(
	db: Db,
	tenant_id: string,
	input: FactoryRequest,
	get_models: () => Promise<TenantModels>,
): Promise<Team> {
	if (input.starter_id !== undefined)
		return starter_team(
			db,
			tenant_id,
			input.starter_id,
			get_models,
			input.model_id,
		);

	return { members: input.members ?? [] };
}

/** The role preset a member starts from: a team lead's is the lead's. */
const preset_role = (member: FactoryInput['members'][number]) =>
	member.role === 'member' ? 'member' : 'lead';

/**
 * Throws unless the teams a new factory is given can stand
 * (`team_plan_problems`); without teams it has one and is not checked
 * here. Members name their team by index.
 */
function check_teams(team: Team) {
	if (!team.teams?.length) return;

	const teams = team.teams;

	const [problem] = team_plan_problems({
		teams,
		members: team.members.map((member, index) => ({
			name:
				member.agent?.name ??
				factory_preset(member.agent_id ?? '')?.name ??
				`Member ${index + 1}`,
			role: member.role,
			team: teams[member.team ?? 0]?.name ?? '',
		})),
	});

	if (problem) throw new TypeError(problem);
}

/** Throws unless a resolved member can be saved and run. */
function check_member(member: FactoryInput['members'][number]) {
	const preset = factory_preset(member.agent_id ?? '');

	const has_agent = member.agent
		? !!member.agent.name.trim() && !!member.agent.instructions.trim()
		: is_id(member.agent_id ?? '') || !!preset;

	if (
		!has_agent ||
		(!member.agent &&
			preset &&
			preset.role !== preset_role(member)) ||
		!member.model_id.trim() ||
		!member.responsibilities.trim() ||
		!['lead', 'team_lead', 'member'].includes(member.role)
	)
		throw new TypeError(
			'Each member needs a template, role, model and responsibilities.',
		);

	if (
		!v.safeParse(
			v.optional(v.array(v.picklist(['shell', 'classify']))),
			member.allowed_tools,
		).success
	)
		throw new TypeError('Allowed tools must be tool names.');
}

export async function create_factory(
	db: Db,
	tenant_id: string,
	input: FactoryRequest,
	by?: ChangeAuthor,
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A factory needs a name.');

	// A starter and its members use one snapshot for this creation only.
	let snapshot: Promise<TenantModels> | undefined;

	const get_models = () =>
		(snapshot ??= list_tenant_models(db, tenant_id));

	const team = await resolve_team(db, tenant_id, input, get_models);

	if (
		team.members.filter((member) => member.role === 'lead').length !==
			1 ||
		team.members.length < 2
	)
		throw new TypeError(
			'A factory needs one lead and at least one member.',
		);

	check_teams(team);

	for (const member of team.members) check_member(member);
	const { models } = await get_models();

	for (const member of team.members)
		model_connection(models, member.model_id.trim());

	const factory_id = await insert_factory(
		db,
		tenant_id,
		{
			...team,
			name,
			description: input.description.trim(),
			members: team.members.map((member) => ({
				...member,
				allowed_tools: [...new Set(member.allowed_tools ?? [])],
				model_id: member.model_id.trim(),
				responsibilities: member.responsibilities.trim(),
			})),
		},
		by,
	);

	return factory_id;
}

export async function update_factory_member(
	db: Db,
	tenant_id: string,
	factory_id: string,
	member_id: string,
	input: {
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
		/** The member agent's own name and instructions, when edited too. */
		agent?: { name: string; instructions: string };
	},
	by?: ChangeAuthor,
) {
	if (!is_id(factory_id) || !is_id(member_id))
		throw new TypeError('Invalid factory or member.');

	const agent = input.agent && {
		name: input.agent.name.trim(),
		instructions: input.agent.instructions.trim(),
	};

	if (agent && (!agent.name || !agent.instructions))
		throw new TypeError('A member needs a name and instructions.');

	const responsibilities = input.responsibilities.trim();
	const model_id = input.model_id.trim();

	if (!responsibilities || !model_id)
		throw new TypeError(
			'A member needs a model and responsibilities.',
		);

	if (
		!v.safeParse(
			v.array(v.picklist(['shell', 'classify'])),
			input.allowed_tools,
		).success
	)
		throw new TypeError(
			'Allowed tools must be supported tool names.',
		);

	await run_model_connection(db, tenant_id, model_id);

	const change: Parameters<typeof db_update_factory_member>[4] = {
		responsibilities,
		model_id,
		allowed_tools: [...new Set(input.allowed_tools)],
	};

	if (agent) change.agent = agent;

	return db_update_factory_member(
		db,
		tenant_id,
		factory_id,
		member_id,
		change,
		by,
	);
}

/** Both role presets new factory members start from, lead first. */
export function get_factory_presets(db: Db, tenant_id: string) {
	return list_factory_presets(db, tenant_id);
}

/** Saves the tenant's version of a role preset. New factories use it. */
export async function save_factory_preset(
	db: Db,
	tenant_id: string,
	role: FactoryPreset['role'],
	input: {
		name: string;
		instructions: string;
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
	},
	by?: ChangeAuthor,
) {
	const preset = {
		name: input.name.trim(),
		instructions: input.instructions.trim(),
		responsibilities: input.responsibilities.trim(),
		model_id: input.model_id.trim(),
		allowed_tools: [...new Set(input.allowed_tools)],
	};

	if (
		!preset.name ||
		!preset.instructions ||
		!preset.responsibilities ||
		!preset.model_id
	)
		throw new TypeError(
			'A preset needs a name, instructions, responsibilities and a model.',
		);

	if (
		!v.safeParse(
			v.array(v.picklist(['shell', 'classify'])),
			preset.allowed_tools,
		).success
	)
		throw new TypeError(
			'Allowed tools must be supported tool names.',
		);

	await run_model_connection(db, tenant_id, preset.model_id);
	await upsert_factory_preset(db, tenant_id, role, preset, by);
}

/** Back to the built-in preset for a role. */
export function reset_factory_preset(
	db: Db,
	tenant_id: string,
	role: FactoryPreset['role'],
	by?: ChangeAuthor,
) {
	return delete_factory_preset(db, tenant_id, role, by);
}

export function list_factories(db: Db, tenant_id: string) {
	return db_list_factories(db, tenant_id);
}

/** Follow a tenant's factories; notifications are only wakeups. */
export async function* follow_factories(
	db: Db,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;

	const changes = wakes(
		(wake) =>
			db.listen('factories_changed', (payload) => {
				if (payload === undefined || payload === tenant_id) wake();
			}),
		options,
	);

	for await (const _ of changes) {
		const factories = await db_list_factories(db, tenant_id);
		const snapshot = JSON.stringify(factories);

		if (snapshot === last) continue;
		last = snapshot;
		yield factories;
	}
}

export function get_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_get_factory(db, tenant_id, factory_id)
		: Promise.resolve(undefined);
}

/**
 * Sets how a factory's rooms run. A blank conversation prompt or a
 * null turn limit restores the built-in.
 */
export function set_factory_settings(
	db: Db,
	tenant_id: string,
	factory_id: string,
	settings: {
		conversation_prompt: string;
		turn_limit: number | null;
		listen: boolean;
	},
	by?: ChangeAuthor,
) {
	const prompt = settings.conversation_prompt.trim();

	if (prompt.length > conversation_prompt_limit)
		throw new TypeError('The conversation prompt is too long.');

	if (
		settings.turn_limit !== null &&
		(!Number.isInteger(settings.turn_limit) ||
			settings.turn_limit < 1 ||
			settings.turn_limit > 2147483647)
	)
		throw new TypeError(
			'The turn limit must be a whole number above 0.',
		);

	return is_id(factory_id)
		? update_factory_settings(
				db,
				tenant_id,
				factory_id,
				{
					conversation_prompt: prompt || null,
					turn_limit: settings.turn_limit,
					listen: settings.listen,
				},
				by,
			)
		: Promise.resolve(false);
}

/** Changes a factory's name and description; false when there is none. */
export async function rename_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
	input: { name: string; description: string },
	by?: ChangeAuthor,
) {
	const name = input.name.trim();
	const description = input.description.trim();

	if (!name) throw new TypeError('A factory needs a name.');

	if (
		name.length > factory_text_limits.name ||
		description.length > factory_text_limits.description
	)
		throw new TypeError('The name or description is too long.');

	return is_id(factory_id)
		? db_rename_factory(
				db,
				tenant_id,
				factory_id,
				{ name, description },
				with_reason(by, 'Renamed'),
			)
		: false;
}

/**
 * The factory a described run created, when creation decided the work
 * was a team's; null when it made an agent or workflow, or nothing.
 */
export function get_run_factory(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return is_id(run_id)
		? db_get_run_factory(db, tenant_id, run_id)
		: Promise.resolve(null);
}
