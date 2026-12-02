import {
	agent_fit_limits,
	agent_fit_request,
	fitting_agents,
} from '@werkerai/rules';
import { ask_each, no_spend } from '../../classifier/ask-each.ts';
import {
	save_classifier_usage,
	workspace_classifier,
} from '../../classifier/classifier.ts';
import type { AgentFitter } from '../../workflow/types.ts';
import { log } from '../events.ts';
import type { RunScope } from '../scope.ts';

/** How long scoring the saved agents may take before all are shown. */
export const agent_fit_timeout_ms = 20_000;

/**
 * The saved agents to show the generator for a request: classify@1 is
 * asked of each role, and only the clear noes are left out
 * (`fitting_agents`). The calls' tokens and cost are added to the
 * run's usage. Never throws: without a classifier, or on a failure,
 * every agent is shown, as before.
 */
export function agent_fitter(
	scope: Pick<
		RunScope,
		'db' | 'master_key' | 'workspace_id' | 'run_id'
	>,
	timeout_ms = agent_fit_timeout_ms,
): AgentFitter {
	const { db, master_key, workspace_id, run_id } = scope;

	return async (request, agents) => {
		if (!agents.length) return agents;

		const spent = no_spend();

		try {
			const source = await workspace_classifier(
				db,
				master_key,
				workspace_id,
			);

			if (!('call' in source)) return agents;

			const probabilities = await ask_each(
				source.call,
				agents.map((agent) => agent_fit_request(request, agent)),
				'fits',
				{ spent, timeout_ms, text_limit: agent_fit_limits.request },
			);

			return fitting_agents(agents, probabilities);
		} catch (cause) {
			log(run_id, `agent fit failed: ${String(cause)}`);

			return agents;
		} finally {
			if (spent.model)
				await save_classifier_usage(
					db,
					workspace_id,
					run_id,
					spent,
				).catch(() => {});
		}
	};
}
