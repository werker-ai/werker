import { clip_ends } from './score-evidence.ts';
import { settled_answer } from './settled.ts';

/** The longest text each agent-fit question sends. */
export const agent_fit_limits = { request: 2000, role: 600 } as const;

/** A saved agent as the generator is shown it: name and role. */
type Agent = { name: string; instructions: string };

/**
 * Asked of classify@1 for each saved agent before the generator plans:
 * could the agent's role do this work, or one stage of it? Lean state:
 * the request, and the agent's name and role. Code decides with
 * `fitting_agents`.
 */
export function agent_fit_request(request: string, agent: Agent) {
	return {
		state: {
			request: clip_ends(request, agent_fit_limits.request),
			agent: {
				name: agent.name,
				role: clip_ends(agent.instructions, agent_fit_limits.role),
			},
		},
		questions: {
			fits: {
				type: 'bool',
				instructions:
					'Could `agent`, as its role describes it, do the work `request` asks for, or one stage of it?',
				criteria: {
					true: 'Its role covers the work or a stage of it, such as the same kind of task on any subject.',
					false:
						'Its role is about other work that no part of the request needs.',
				},
			},
		},
	} as const;
}

/**
 * The saved agents the generator is shown: every one not clearly ruled
 * out (below 0.3). A yes, an unsettled answer or no answer keeps the
 * agent, as the generator would have seen it before; only a clear no
 * drops it.
 */
export function fitting_agents<T extends Agent>(
	agents: readonly T[],
	probabilities: readonly (number | null)[],
): T[] {
	return agents.filter((_, index) => {
		const probability = probabilities[index] ?? null;

		return (
			probability === null || settled_answer(probability) !== 'no'
		);
	});
}
