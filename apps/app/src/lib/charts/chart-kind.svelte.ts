/**
 * How charts of values per day are drawn: as areas or as bars. One
 * choice for every such chart, the viewer's, kept in this browser;
 * storage can be unavailable, so keeping it is optional.
 */

export type ChartKind = 'area' | 'bars';

const key = 'werker:chart-kind';

function stored(): ChartKind {
	try {
		return localStorage.getItem(key) === 'bars' ? 'bars' : 'area';
	} catch {
		return 'area';
	}
}

export const chart_kind = $state<{ current: ChartKind }>({
	current: stored(),
});

export function choose_chart_kind(value: string) {
	// Clicking the chosen one again sends an empty value; keep it.
	if (value !== 'area' && value !== 'bars') return;
	chart_kind.current = value;

	try {
		localStorage.setItem(key, value);
	} catch {
		// Not kept; the choice still holds for this visit.
	}
}
