import type { Membership, RunPreferences } from '@werkerai/domain';
import { is_role } from './access.ts';
import type { Auth } from './auth.ts';

export type MemberRow = Partial<RunPreferences> & {
	id: string;
	organizationId: string;
	userId: string;
	role: string;
	createdAt: Date;
};

export type OrganizationRow = { id: string; name: string };

/** A user's membership row: they have one at most (001_schema.sql). */
export async function find_member(auth: Auth, user_id: string) {
	const { adapter } = await auth.$context;

	return adapter.findOne<MemberRow>({
		model: 'member',
		where: [{ field: 'userId', value: user_id }],
	});
}

/** A user's workspace and role as they are now, or null. */
export async function find_membership(
	auth: Auth,
	user_id: string,
): Promise<Membership | null> {
	const { adapter } = await auth.$context;
	const member = await find_member(auth, user_id);

	if (!member || !is_role(member.role)) return null;

	const organization = await adapter.findOne<OrganizationRow>({
		model: 'organization',
		where: [{ field: 'id', value: member.organizationId }],
	});

	const membership = {
		workspace_id: member.organizationId,
		workspace_name: organization?.name ?? '',
		role: member.role,
	};

	if (
		!member.new_run_model &&
		!member.new_planning_model &&
		!member.hide_dictation
	)
		return membership;

	return {
		...membership,
		run_preferences: {
			new_run_model: member.new_run_model ?? null,
			new_planning_model: member.new_planning_model ?? null,
			hide_dictation: !!member.hide_dictation,
		},
	};
}

/** Updates only the signed-in person's membership in their active workspace. */
export async function save_member_run_preferences(
	auth: Auth,
	user_id: string,
	workspace_id: string,
	preferences: RunPreferences,
) {
	const { adapter } = await auth.$context;

	const saved = await adapter.update({
		model: 'member',
		where: [
			{ field: 'userId', value: user_id },
			{ field: 'organizationId', value: workspace_id },
		],
		update: preferences,
	});

	if (!saved) throw new TypeError('No such workspace membership.');
}
