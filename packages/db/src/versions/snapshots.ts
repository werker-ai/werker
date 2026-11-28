import {
	factory_presets,
	type DefinitionSnapshot,
	type PresetSnapshot,
	type SnapshotOf,
	type VersionedEntity,
	type VersionedType,
} from '@werkerai/domain';
import type { Queryable } from '../client.ts';

const member_settings = `'role', m.role,
	'responsibilities', m.responsibilities,
	'model_id', m.model_id,
	'allowed_tools', to_jsonb(m.allowed_tools)`;

/** Each definition as one JSON value, read by its ID (`$1`). */
const snapshot_sql = {
	agent: `SELECT jsonb_build_object(
		'name', a.name, 'instructions', a.instructions, 'task', a.task,
		'member', (
			SELECT jsonb_build_object('factory_id', m.factory_id, ${member_settings})
			FROM factory_members m WHERE m.agent_id = a.id
			ORDER BY m.id LIMIT 1)) AS snapshot
	 FROM agents a WHERE a.id = $1::uuid`,
	workflow: `SELECT jsonb_build_object(
		'name', w.name, 'description', w.description,
		'steps', coalesce((
			SELECT jsonb_agg(jsonb_build_object(
				'name', s.name, 'agent_id', s.agent_id,
				'instructions', s.instructions) ORDER BY s.position)
			FROM workflow_steps s WHERE s.workflow_id = w.id), '[]'::jsonb)) AS snapshot
	 FROM workflows w WHERE w.id = $1::uuid`,
	// Teams by name, in order; each member's team by name (none for the
	// factory lead). Members in the factory's order: the lead, then each
	// team's lead and members.
	factory: `SELECT jsonb_build_object(
		'name', f.name, 'description', f.description,
		'conversation_prompt', f.conversation_prompt,
		'turn_limit', f.turn_limit, 'listen', f.listen,
		'teams', coalesce((
			SELECT jsonb_agg(jsonb_build_object('name', t.name, 'purpose', t.purpose)
				ORDER BY t.position, t.id)
			FROM factory_teams t WHERE t.factory_id = f.id), '[]'::jsonb),
		'members', coalesce((
			SELECT jsonb_agg(jsonb_build_object(
				'agent_id', m.agent_id, 'name', a.name,
				'instructions', a.instructions, ${member_settings})
				|| CASE WHEN m.role <> 'lead' AND t.name IS NOT NULL
				        THEN jsonb_build_object('team', t.name) ELSE '{}'::jsonb END
				ORDER BY m.role <> 'lead', t.position, m.role <> 'team_lead', m.id)
			FROM factory_members m JOIN agents a ON a.id = m.agent_id
			LEFT JOIN factory_teams t ON t.id = m.team_id
			WHERE m.factory_id = f.id AND m.removed_at IS NULL), '[]'::jsonb)) AS snapshot
	 FROM factories f WHERE f.id = $1::uuid`,
	factory_preset: `SELECT jsonb_build_object(
		'customised', true, 'name', p.name,
		'instructions', p.instructions,
		'responsibilities', p.responsibilities, 'model_id', p.model_id,
		'allowed_tools', to_jsonb(p.allowed_tools)) AS snapshot
	 FROM factory_presets p WHERE p.role = $1`,
	factory_starter: `SELECT jsonb_build_object(
		'name', s.name, 'description', s.description,
		'conversation_prompt', s.conversation_prompt,
		'turn_limit', s.turn_limit, 'listen', s.listen,
		'teams', s.teams, 'members', s.members) AS snapshot
	 FROM factory_starters s WHERE s.id = $1::uuid`,
} as const satisfies Record<VersionedType, string>;

/** The built-in preset of a role, as a snapshot; undefined for no such role. */
export function builtin_preset_snapshot(
	role: string,
): PresetSnapshot | undefined {
	const builtin = Object.values(factory_presets).find(
		(preset) => preset.role === role,
	);

	return (
		builtin && {
			customised: false,
			name: builtin.name,
			instructions: builtin.instructions,
			responsibilities: builtin.responsibilities,
			model_id: null,
			allowed_tools: null,
		}
	);
}

/**
 * A definition as it is saved now, inside the caller's transaction.
 * Undefined when it does not exist; a role preset the tenant has not
 * edited is the built-in.
 */
export async function read_snapshot<Type extends VersionedType>(
	client: Queryable,
	entity: { type: Type; id: string },
): Promise<SnapshotOf[Type] | undefined>;
export async function read_snapshot(
	client: Queryable,
	entity: VersionedEntity,
): Promise<DefinitionSnapshot | undefined> {
	const { rows } = await client.query<{
		snapshot: DefinitionSnapshot;
	}>(snapshot_sql[entity.type], [entity.id]);

	if (rows[0]) return rows[0].snapshot;

	return entity.type === 'factory_preset'
		? builtin_preset_snapshot(entity.id)
		: undefined;
}
