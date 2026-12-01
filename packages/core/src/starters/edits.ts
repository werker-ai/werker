import {
	get_factory_starter,
	update_factory_starter_content,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	FactoryRoomSettings,
	FactoryStarter,
	FactoryStarterContent,
	FactoryStarterMember,
	WorkspaceModels,
} from '@werkerai/domain';
import {
	starter_proposal_problems,
	starter_settings_problems,
} from '@werkerai/rules';
import { starter_offer, with_reason } from '../factory-starters.ts';
import { is_id } from '../ids.ts';

async function read_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
) {
	return is_id(starter_id)
		? get_factory_starter(db, workspace_id, starter_id)
		: undefined;
}

/**
 * Writes a starter's new content as its next version, only over the
 * starter the edit was made from: one written since is not overwritten.
 */
async function write_edit(
	db: Db,
	workspace_id: string,
	starter: FactoryStarter,
	content: FactoryStarterContent,
	by: ChangeAuthor,
) {
	const written = await update_factory_starter_content(
		db,
		workspace_id,
		starter.id,
		content,
		by,
		starter.updated_at,
	);

	if (!written)
		throw new TypeError(
			'The starter changed while you edited it. Open it again and redo the edit.',
		);

	return { starter_id: starter.id, starter_name: starter.name };
}

/**
 * Changes one member of a starter, the one at `input.index` in its
 * members (the lead first); its role and team stay. The member's model
 * must be one the workspace offers or the one it has now, and its tools
 * ones the workspace has or the starter's members have now. Undefined
 * when there is no such starter or member.
 */
export async function edit_starter_member(
	db: Db,
	workspace_id: string,
	starter_id: string,
	input: Omit<FactoryStarterMember, 'role' | 'team'> & {
		index: number;
	},
	get_models: () => Promise<WorkspaceModels>,
	by?: ChangeAuthor,
) {
	const { index } = input;
	const starter = await read_starter(db, workspace_id, starter_id);
	const before = Number.isInteger(index) && starter?.members[index];

	if (!starter || !before) return undefined;

	const member: FactoryStarterMember = {
		role: before.role,
		name: input.name.trim(),
		instructions: input.instructions.trim(),
		responsibilities: input.responsibilities.trim(),
		model_id: input.model_id.trim(),
		allowed_tools: [...new Set(input.allowed_tools)],
	};

	if (before.team !== undefined) member.team = before.team;

	const members = starter.members.map((each, at) =>
		at === index ? member : each,
	);

	const offer = await starter_offer(db, workspace_id, get_models);

	// The room settings are not edited here: only the team is checked.
	const [problem] = starter_proposal_problems(
		{ ...starter, turn_limit: null },
		{ ...starter, members, turn_limit: null },
		{
			models: offer.models,
			tools: [
				...new Set([
					...offer.tools,
					...starter.members.flatMap((each) => each.allowed_tools),
				]),
			],
		},
	);

	if (problem) throw new TypeError(problem);

	return write_edit(
		db,
		workspace_id,
		starter,
		{ ...starter, members },
		with_reason(by, `Edited ${member.name}`),
	);
}

/**
 * Sets how rooms run in factories made from a starter. A blank
 * conversation prompt or a null turn limit is the built-in. Undefined
 * when there is no such starter.
 */
export async function edit_starter_settings(
	db: Db,
	workspace_id: string,
	starter_id: string,
	settings: FactoryRoomSettings,
	by?: ChangeAuthor,
) {
	const [problem] = starter_settings_problems(settings);

	if (problem) throw new TypeError(problem);

	const starter = await read_starter(db, workspace_id, starter_id);

	if (!starter) return undefined;

	return write_edit(
		db,
		workspace_id,
		starter,
		{
			teams: starter.teams,
			members: starter.members,
			conversation_prompt:
				settings.conversation_prompt?.trim() || null,
			turn_limit: settings.turn_limit,
			listen: settings.listen,
		},
		with_reason(by, 'Edited the room settings'),
	);
}
