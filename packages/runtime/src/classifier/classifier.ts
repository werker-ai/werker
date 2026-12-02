import {
	metered_classifier,
	open_secret,
	secret_context,
	type ClassifyUsage,
} from '@werkerai/connections';
import {
	add_run_usage,
	list_capability_bindings,
	type Db,
} from '@werkerai/db';

/**
 * The workspace's classify@1, called with the bound connection's own key,
 * opened here for this use only; or why there is none (not bound, or
 * its connection cannot serve it).
 */
export async function workspace_classifier(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
): Promise<
	| { call: ReturnType<typeof metered_classifier> }
	| { unavailable: string }
> {
	const binding = (
		await list_capability_bindings(db, workspace_id)
	).find(
		(bound) => bound.name === 'classify' && bound.version === '1',
	);

	if (!binding)
		return {
			unavailable: 'classify@1 is not bound for this workspace',
		};

	try {
		const connection = {
			id: binding.connection_id,
			adapter: binding.adapter,
		};

		return {
			call: metered_classifier({
				connection: binding.base_url
					? { ...connection, base_url: binding.base_url }
					: connection,
				secret:
					binding.secret_id && binding.sealed
						? open_secret(
								master_key,
								binding.sealed,
								secret_context(workspace_id, binding.secret_id),
							)
						: undefined,
				model_id: binding.model_id,
			}),
		};
	} catch (cause) {
		return {
			unavailable:
				cause instanceof Error ? cause.message : String(cause),
		};
	}
}

/**
 * A classify@1 call made for a run outside its session (the read-along
 * check, a decide step, the outcome label), added to the run's usage
 * under the classifier's model. The session total written when the run
 * finishes never replaces it.
 */
export function save_classifier_usage(
	db: Db,
	workspace_id: string,
	run_id: string,
	spent: { model: string; usage: ClassifyUsage | null },
) {
	const { model, usage } = spent;

	if (!usage) return Promise.resolve();

	return add_run_usage(db, workspace_id, run_id, [
		{
			model,
			input_tokens: usage.input_tokens,
			output_tokens: usage.output_tokens,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost: usage.cost_usd,
		},
	]);
}
