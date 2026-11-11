/** A count for a small space: `940`, `12.3k`, `4.1M`. */
export function compact_number(value: number) {
	return new Intl.NumberFormat(undefined, {
		notation: 'compact',
		maximumFractionDigits: 1,
	}).format(value);
}

/**
 * US dollars. Model spend is often fractions of a cent, so small
 * amounts keep enough digits to not read as zero.
 */
export function format_cost(value: number) {
	if (value === 0) return '$0';
	const digits = value < 0.01 ? 4 : 2;

	return new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency: 'USD',
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(value);
}

/** US dollars for an axis label, as short as it can be: `$0.002`, `$1.5`. */
export function axis_cost(value: number) {
	return new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency: 'USD',
		minimumFractionDigits: 0,
		maximumFractionDigits: 4,
	}).format(value);
}
