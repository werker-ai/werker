import {
	docker_cloud_size,
	sandbox_adapter_names,
	sandbox_default_size,
	type CostParts,
	type PriceList,
	type SandboxAdapterName,
	type SandboxUsage,
	type ServiceCalls,
} from '@werkerai/domain';

const is_adapter = (
	name: string | null,
): name is SandboxAdapterName =>
	sandbox_adapter_names.some((adapter) => adapter === name);

/**
 * What one sandbox's time cost: seconds × (CPUs × the CPU-second
 * price + GiB × the GiB-second price), at the size its events recorded
 * or else the provider's default size. Null when its adapter has no
 * price, or a price is set for a size that is not known.
 */
export function sandbox_cost(
	usage: SandboxUsage,
	prices: PriceList,
): number | null {
	if (!is_adapter(usage.adapter)) return null;
	const adapter = usage.adapter;

	const price = prices.sandboxes.find(
		(item) => item.adapter === adapter,
	);

	if (
		!price ||
		(price.cpu_second === null && price.gib_second === null)
	)
		return null;

	const fallback = sandbox_default_size[adapter];

	// Older Docker Cloud events recorded the requested limits, not the tier.
	const size =
		adapter === 'docker-cloud' ? docker_cloud_size(usage) : usage;

	const cpus = size.cpus ?? fallback?.cpus ?? null;
	const memory_mb = size.memory_mb ?? fallback?.memory_mb ?? null;

	if (price.cpu_second !== null && cpus === null) return null;

	if (price.gib_second !== null && memory_mb === null) return null;

	const cpu_part =
		price.cpu_second === null ? 0 : (cpus ?? 0) * price.cpu_second;

	const memory_part =
		price.gib_second === null
			? 0
			: ((memory_mb ?? 0) / 1024) * price.gib_second;

	return usage.seconds * (cpu_part + memory_part);
}

/** What calls to one service cost; null when it has no price. */
export function service_cost(
	calls: Pick<ServiceCalls, 'service' | 'calls'>,
	prices: PriceList,
): number | null {
	const price = prices.services.find(
		(item) => item.service === calls.service,
	);

	return price ? calls.calls * price.per_call : null;
}

/**
 * The three parts of what some work cost, added up. A part with usage
 * and no price is left out of the total, has a null cost, and makes the
 * result incomplete; a part with no usage costs 0.
 */
export function cost_parts(
	model_cost: number,
	sandboxes: readonly SandboxUsage[],
	services: readonly Pick<ServiceCalls, 'service' | 'calls'>[],
	prices: PriceList,
): CostParts {
	const sandbox_seconds = sandboxes.reduce(
		(sum, usage) => sum + usage.seconds,
		0,
	);

	const sandbox_costs = sandboxes.flatMap((usage) =>
		usage.seconds > 0 ? [sandbox_cost(usage, prices)] : [],
	);

	const service_calls = services.reduce(
		(sum, calls) => sum + calls.calls,
		0,
	);

	const service_costs = services.flatMap((calls) =>
		calls.calls > 0 ? [service_cost(calls, prices)] : [],
	);

	const sandbox_cost_total = sandbox_costs.includes(null)
		? null
		: sandbox_costs.reduce<number>(
				(sum, cost) => sum + (cost ?? 0),
				0,
			);

	const service_cost_total = service_costs.includes(null)
		? null
		: service_costs.reduce<number>(
				(sum, cost) => sum + (cost ?? 0),
				0,
			);

	return {
		model_cost,
		sandbox_seconds,
		sandbox_cost: sandbox_cost_total,
		service_calls,
		service_cost: service_cost_total,
		total:
			model_cost +
			(sandbox_cost_total ?? 0) +
			(service_cost_total ?? 0),
		complete:
			sandbox_cost_total !== null && service_cost_total !== null,
	};
}

/**
 * Whether a model's recorded cost is unknown rather than free: it used
 * tokens and its provider's catalog gives it no price, as for
 * `typesafe/jev-latest`. Werker keeps no price table of its own.
 */
export const model_cost_unknown = (usage: {
	input_tokens: number;
	output_tokens: number;
	cost: number;
}) =>
	usage.cost === 0 && usage.input_tokens + usage.output_tokens > 0;
