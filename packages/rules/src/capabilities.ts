import type { CapabilityRef } from '@werkerai/domain';

export type CapabilityMismatch = CapabilityRef & {
	readonly available?: string;
};

/**
 * Lists the capabilities a saved program needs that are missing or
 * available only at a different version.
 */
export function unmet_capabilities(
	required: readonly CapabilityRef[],
	available: readonly CapabilityRef[],
): CapabilityMismatch[] {
	const versions = new Map(
		available.map((capability) => [
			capability.name,
			capability.version,
		]),
	);

	return required.flatMap((capability) => {
		const version = versions.get(capability.name);

		if (version === capability.version) return [];

		return [
			version === undefined
				? capability
				: { ...capability, available: version },
		];
	});
}
