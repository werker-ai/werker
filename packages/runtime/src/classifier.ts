import {
	metered_classifier,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import { list_capability_bindings, type Db } from '@werkerai/db';

/**
 * The tenant's classify@1, called with the bound connection's own key,
 * opened here for this use only; or why there is none (not bound, or
 * its connection cannot serve it).
 */
export async function tenant_classifier(
	db: Db,
	master_key: Buffer,
	tenant_id: string,
): Promise<
	| { call: ReturnType<typeof metered_classifier> }
	| { unavailable: string }
> {
	const binding = (
		await list_capability_bindings(db, tenant_id)
	).find(
		(bound) => bound.name === 'classify' && bound.version === '1',
	);

	if (!binding)
		return { unavailable: 'classify@1 is not bound for this tenant' };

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
								secret_context(tenant_id, binding.secret_id),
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
