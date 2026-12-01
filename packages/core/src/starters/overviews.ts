import {
	get_factory,
	get_factory_starter,
	list_factories,
	list_factory_starters,
	list_starter_factories,
	read_factory_requests,
	read_starter_work,
	type Db,
	type StarterWork,
} from '@werkerai/db';
import type {
	Factory,
	FactoryStarter,
	StarterCandidate,
	StarterCopyPreview,
	StarterOverview,
} from '@werkerai/domain';
import {
	diff_starter_content,
	starter_content,
	starter_drift,
	starter_outcomes,
} from '@werkerai/rules';
import { is_id } from '../ids.ts';

const no_work = {
	factories: 0,
	finished: 0,
	done: 0,
	cost_typical: null,
	complete: true,
};

/** A starter with how its factories have done and which have drifted. */
function overview(
	starter: FactoryStarter,
	work: readonly StarterWork[],
	factories: readonly Factory[],
): StarterOverview {
	const own = work.find((row) => row.starter_id === starter.id);

	return {
		...starter,
		outcomes: starter_outcomes(own ?? no_work),
		drift: factories
			.filter((factory) => factory.starter?.id === starter.id)
			.flatMap((factory) => {
				const changes = starter_drift(starter, factory);

				return changes.length
					? [
							{
								factory_id: factory.id,
								factory_name: factory.name,
								changes,
							},
						]
					: [];
			}),
	};
}

/**
 * A workspace's starters by name, each with how the factories linked to
 * it have done over all their requests and which of those factories'
 * teams now differ from it.
 */
export async function list_starter_overviews(
	db: Db,
	workspace_id: string,
): Promise<StarterOverview[]> {
	const [starters, work, factories] = await Promise.all([
		list_factory_starters(db, workspace_id),
		read_starter_work(db, workspace_id),
		list_starter_factories(db, workspace_id),
	]);

	return starters.map((starter) =>
		overview(starter, work, factories),
	);
}

/** One starter's overview; undefined when the workspace has no such starter. */
export async function get_starter_overview(
	db: Db,
	workspace_id: string,
	starter_id: string,
): Promise<StarterOverview | undefined> {
	if (!is_id(starter_id)) return undefined;

	const [starter, work, factories] = await Promise.all([
		get_factory_starter(db, workspace_id, starter_id),
		read_starter_work(db, workspace_id, starter_id),
		list_starter_factories(db, workspace_id, starter_id),
	]);

	return starter && overview(starter, work, factories);
}

/**
 * What copying a factory's team back to its starter would change:
 * from the starter now to the factory's team. Undefined when there is
 * no such factory or it has no starter.
 */
export async function preview_starter_copy(
	db: Db,
	workspace_id: string,
	factory_id: string,
): Promise<StarterCopyPreview | undefined> {
	const factory = is_id(factory_id)
		? await get_factory(db, workspace_id, factory_id)
		: undefined;

	const starter =
		factory?.starter &&
		(await get_factory_starter(db, workspace_id, factory.starter.id));

	if (!factory || !starter) return undefined;

	return {
		starter_id: starter.id,
		starter_name: starter.name,
		factory_id: factory.id,
		factory_name: factory.name,
		changes: diff_starter_content(starter, starter_content(factory)),
	};
}

/**
 * The factories that could be saved as a starter: those with no
 * starter, oldest first, with how many requests each has finished.
 */
export async function list_starter_candidates(
	db: Db,
	workspace_id: string,
): Promise<StarterCandidate[]> {
	const [factories, requests] = await Promise.all([
		list_factories(db, workspace_id),
		read_factory_requests(db, workspace_id),
	]);

	return factories
		.filter((factory) => !factory.starter)
		.map((factory) => ({
			id: factory.id,
			name: factory.name,
			description: factory.description,
			members: starter_content(factory).members.map((member) => ({
				name: member.name,
				role: member.role,
			})),
			finished:
				requests.find((row) => row.factory_id === factory.id)
					?.finished ?? 0,
		}));
}
