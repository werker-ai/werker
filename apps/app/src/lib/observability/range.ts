import {
	observability_ranges,
	type ObservabilityRange,
} from '@werkerai/domain';

/**
 * The range in a page's address (`?range=30d`, from its search
 * parameters), else the last 7 days.
 */
export function range_of(search: {
	get(name: string): string | null;
}): ObservabilityRange {
	const asked = search.get('range');

	return (
		observability_ranges.find((option) => option.key === asked)
			?.key ?? '7d'
	);
}
