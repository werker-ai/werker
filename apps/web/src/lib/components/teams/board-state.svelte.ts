import { board_marks } from '#lib/factory/board/convert.js';
import { move_member } from '#lib/factory/board/ops.js';
import { board_problems } from '#lib/factory/board/problems.js';
import type {
	Board,
	BoardKind,
	BoardMember,
	BoardPresets,
} from '#lib/factory/board/types.js';
import {
	team_board_copy as copy,
	teams_copy,
} from '#lib/messaging.js';
import type { RunModel } from '@werkerai/domain';
import { has_teams } from '@werkerai/rules';
import { createContext, tick } from 'svelte';
import {
	blocked,
	is_board_key,
	over,
	pick,
	step,
	unmoved,
	type Pick,
} from './keyboard.ts';

export type BoardProps = {
	board: Board;
	kind: BoardKind;
	models: readonly RunModel[];
	presets: BoardPresets;
	editable: boolean;
	/** Saves the board as given, with what changed in a few words. */
	change: (next: Board, reason: string) => Promise<void>;
	/** Opens a member's editor; without it members are not edited here. */
	edit?: ((member: BoardMember) => void) | undefined;
	/**
	 * Removes a member on its own, after a confirm (a factory's). A
	 * starter's board removes one by saving the board without it.
	 */
	remove?: ((member: BoardMember) => void) | undefined;
};

/**
 * The team board's state, shared with its columns and cards: the
 * board as it is (or as it is being saved), the member being moved,
 * what to announce, and the last problem that stopped a save.
 */
export class BoardState {
	readonly #props: () => BoardProps;
	readonly id: string;

	#pending = $state<Board>();
	/** The member being moved, and where it would go. */
	picked = $state<Pick>();
	/** Picked up by a pointer, not the keyboard: nothing is announced. */
	dragging = $state(false);
	/** Spoken by the board's live region. */
	said = $state('');
	problem = $state('');

	readonly board: Board;
	readonly marks: ReturnType<typeof board_marks>;
	readonly several: boolean;

	constructor(id: string, props: () => BoardProps) {
		this.id = id;
		this.#props = props;
		this.board = $derived(this.#pending ?? props().board);
		this.marks = $derived(board_marks(this.board));
		this.several = $derived(has_teams(this.board));
	}

	get props() {
		return this.#props();
	}

	team_name(key: string | null) {
		return (
			this.board.teams.find((team) => team.key === key)?.name ?? ''
		);
	}

	member(key: string) {
		return this.board.members.find((member) => member.key === key);
	}

	handle_id(key: string) {
		return `${this.id}-handle-${key}`;
	}

	/** Saves `next` unless it breaks a rule, showing it as it saves. */
	async save(next: Board, reason: string) {
		const problem = board_problems(next)[0] ?? '';

		this.problem = problem;

		if (problem) return;

		this.#pending = next;

		try {
			await this.#props().change(next, reason);
		} finally {
			this.#pending = undefined;
		}
	}

	start(key: string, dragging: boolean) {
		const picked = pick(this.board, key);

		this.picked = picked;
		this.dragging = dragging;

		if (picked && !dragging)
			this.said = copy.picked(
				this.member(key)?.name ?? '',
				this.team_name(picked.team),
				picked.at + 1,
			);

		return picked !== undefined;
	}

	/** The picked member over `team` at `at`; false where it cannot go. */
	over(team: string, at: number) {
		if (!this.picked) return false;

		const next = over(this.board, this.picked, team, at);

		const changed =
			next.team !== this.picked.team || next.at !== this.picked.at;

		this.picked = next;

		if (changed || !this.dragging) this.#say_over(next);

		return !blocked(this.board, next);
	}

	#say_over(picked: Pick) {
		const team = this.team_name(picked.team);

		this.said = blocked(this.board, picked)
			? copy.over_full(team)
			: copy.over(team, picked.at + 1);
	}

	cancel(quiet = false) {
		const name = this.member(this.picked?.key ?? '')?.name;

		if (name && !quiet) this.said = copy.cancelled(name);

		this.picked = undefined;
		this.dragging = false;
	}

	/** Puts the picked member where it is over, if it may go there. */
	async drop() {
		const picked = this.picked;
		const member = this.member(picked?.key ?? '');

		if (!picked || !member) return;

		if (blocked(this.board, picked)) {
			this.said = copy.over_full(this.team_name(picked.team));

			return;
		}

		if (unmoved(this.board, picked)) return this.cancel();

		const team = this.team_name(picked.team);

		const reason =
			picked.team === picked.from
				? teams_copy.moved(member.name)
				: copy.moved_to(member.name, team);

		this.picked = undefined;
		this.dragging = false;
		this.said = copy.dropped(member.name, team);

		const saving = this.save(
			move_member(this.board, picked.key, picked.team, picked.at),
			reason,
		);

		await tick();
		document.getElementById(this.handle_id(member.key))?.focus();
		await saving;
	}

	/** A key on a member's handle: pick up, move, drop or put back. */
	keydown(event: KeyboardEvent, key: string) {
		const own = this.picked?.key === key && !this.dragging;
		const space = event.key === ' ' || event.key === 'Enter';

		if (!own) {
			if (space) {
				event.preventDefault();
				this.start(key, false);
			}

			return;
		}

		if (is_board_key(event.key)) {
			event.preventDefault();
			this.picked = step(this.board, this.picked!, event.key);
			this.#say_over(this.picked);
		} else if (space) {
			event.preventDefault();
			void this.drop();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			this.cancel();
		}
	}
}

export const [get_board, set_board] = createContext<BoardState>();
