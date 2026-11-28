import { team_plan_problems } from '@werkerai/rules';
import { starter_plan } from './convert.ts';
import type { Board } from './types.ts';

/**
 * Why a board cannot be saved, as sentences the board shows before it
 * saves; empty when it can. The rules are the server's own
 * (`team_plan_problems`), read from the board as the plan it saves.
 */
export const board_problems = (board: Board) =>
	team_plan_problems(starter_plan(board));
