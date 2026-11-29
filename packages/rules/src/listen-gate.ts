import type { ListeningTurn } from '@werkerai/domain';
import { settled_band } from './settled.ts';

/**
 * The read-along check, asked of classify@1 before a listening turn
 * runs: lean state (the message, its author, who it addresses and the
 * member reading it) and one judgment per question. Code decides with
 * `listen_gate_skips`.
 */
export function listen_gate_request(turn: ListeningTurn) {
	return {
		state: {
			message: turn.message,
			addressed: turn.addressed,
			member: turn.member,
		},
		questions: {
			about_member: {
				type: 'bool',
				instructions:
					'Is `message` about something that is part of `member.responsibilities`?',
				criteria: {
					true: 'It asks about, changes or needs work that the member is responsible for.',
					false:
						'It is about work that belongs to other members or to no one in particular.',
				},
			},
			covered: {
				type: 'bool',
				instructions:
					'Can the members in `addressed` handle what `message` asks without `member`?',
				criteria: {
					true: 'What it asks is within the responsibilities of the members it addresses.',
					false: 'It needs something only `member` can give.',
				},
			},
		},
	} as const;
}

/**
 * Below this the answer is a clear no. The band up to 0.7 is
 * unsettled, and an unsettled turn still runs: losing a turn that
 * would have spoken costs more than running one that stays quiet.
 */
export const listen_gate_clear_no = settled_band.no;

/**
 * Whether to skip the listening turn: only when the message is clearly
 * not about the member's responsibilities. Missing answers never skip.
 */
export function listen_gate_skips(answers: {
	about_member: number | undefined;
}) {
	const p = answers.about_member;

	return p !== undefined && p >= 0 && p < listen_gate_clear_no;
}
