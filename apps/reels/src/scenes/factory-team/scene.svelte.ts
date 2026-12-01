import type { Factory, FactoryMember } from '@werkerai/domain';
import { emit } from '../../kit/events.ts';
import type { Director } from '../../stage/director.svelte.ts';
import type { Scene } from '../../stage/types.ts';
import {
	change_state,
	factory_id,
	first_factory,
	model_id,
	no_summary,
	status,
	threads,
} from './data.ts';

const live = $state<{ factory: Factory }>({
	factory: structuredClone(first_factory),
});

const stream = `/factories/${factory_id}/activity`;

emit(stream, 'change', change_state);

emit(stream, 'threads', threads);

emit(stream, 'status', status);

type SavedMember = {
	agent_id: string | null;
	role: FactoryMember['role'];
	team: number | null;
	name?: string;
	instructions?: string;
	responsibilities?: string;
	model_id?: string;
	allowed_tools?: string[];
};

type SavedTeams = {
	teams: { id: string | null; name: string; purpose: string }[];
	members: SavedMember[];
};

const saved_member = (
	saved: SavedMember,
	team_id: string | null,
	at: number,
): FactoryMember => {
	const current = live.factory.members.find(
		(each) => each.agent_id === saved.agent_id,
	);

	return {
		id: current?.id ?? `m-new-${at}`,
		agent_id: current?.agent_id ?? `a-new-${at}`,
		name: current?.name ?? saved.name ?? '',
		instructions: current?.instructions ?? saved.instructions ?? '',
		responsibilities:
			current?.responsibilities ?? saved.responsibilities ?? '',
		model_id: current?.model_id ?? saved.model_id ?? model_id,
		allowed_tools:
			current?.allowed_tools ?? saved.allowed_tools ?? [],
		role: saved.role,
		team_id,
	};
};

const edit_teams = (input: SavedTeams) => {
	const teams = input.teams.map((team, at) => ({
		id: team.id ?? `team-${at + 1}`,
		name: team.name,
		purpose: team.purpose,
		position: at,
	}));

	const members = input.members.map((saved, at) =>
		saved_member(
			saved,
			saved.team === null ? null : (teams[saved.team]?.id ?? null),
			at,
		),
	);

	live.factory = { ...live.factory, teams, members };
};

const save_member = (input: {
	member_id: string;
	agent: { name: string; instructions: string };
	responsibilities: string;
}) => {
	live.factory.members = live.factory.members.map((each) =>
		each.id === input.member_id
			? {
					...each,
					name: input.agent.name,
					instructions: input.agent.instructions,
					responsibilities: input.responsibilities,
				}
			: each,
	);
};

async function overview(d: Director) {
	await d.wait(900);
	await d.zoom('[aria-label="Team now"]', 1.15);
	await d.wait(700);
	await d.wide();
	await d.click('text=Setup');
	await d.click('a[href="/factories/bookings/team"]');
	await d.wait(500);
}

async function open_member(d: Director) {
	await d.zoom('article:has([aria-label="Edit Check"])', 1.2);
	await d.click('[aria-label="Edit Check"]');
	await d.wait(500);
	await d.zoom('[role="dialog"]', 1.2);
	await d.wait(900);
}

async function change_member(d: Director) {
	await d.click('[role="dialog"] textarea');
	await d.type(' Run the booking form on a phone too.');
	await d.click('[role="dialog"] button[type="submit"]');
	await d.wait(500);
	await d.wide();
	await d.wait(700);
}

async function add_team(d: Director) {
	await d.click('text=Add team');
	await d.wait(300);
	await d.click('[data-slot="popover-content"] input');
	d.select();
	await d.type('Docs');
	await d.click(
		'[data-slot="popover-content"] button[type="submit"]',
	);
	await d.wait(900);
}

async function move_member(d: Director) {
	await d.click('[aria-label="More for Write"]');
	await d.click('text=Move to team');
	await d.click('text=Docs');
	await d.wait(500);

	// On a phone the team is a column past the right edge.
	const name = await d.find('text=Docs');
	await d.zoom_to((d.phone && name.closest('section')) || name, 1.3);
	await d.wait(600);
}

export const scene: Scene = {
	start: `/factories/${factory_id}`,
	handlers: {
		get_factory: () => $state.snapshot(live.factory),
		get_change: () => change_state,
		get_history: () => [],
		get_builtin_room_settings: () => ({
			conversation_prompt: 'Be brief.',
			turn_limit: 24,
		}),
		get_factory_starters: () => [],
		get_room_metrics: () => [],
		get_work_metrics: () => no_summary,
		get_work_breakdown: () => [],
		update_factory_member: save_member,
		edit_factory_teams: ({
			factory_id: _id,
			...input
		}: SavedTeams & { factory_id: string }) => edit_teams(input),
	},
	script: async (d) => {
		await overview(d);
		await open_member(d);
		await change_member(d);
		await add_team(d);
		await move_member(d);
		await d.wide();
		await d.scroll_to('text=Members');
		await d.wait(1200);
	},
};
