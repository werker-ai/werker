/**
 * Number, time and label formats for the observability views, ported
 * from my-pi's pi-observability (`web/src/lib/format.ts` and
 * `number-crunch.ts`) so the views read the same.
 */

import { parse_time } from '#lib/duration.js';
import { observability_copy } from '#lib/messaging.js';

/** 0.5, 940, 12.3k, 4.1m. */
export const number_crunch = (num: number | string): string => {
	if (!num || num === '' || num === '0') return '0';

	const suffixes = ['', 'k', 'm', 'b', 't'];
	const num_value = Number(num);
	const num_absolute = Math.abs(num_value);
	const sign = Math.sign(num_value);

	if (Number.isNaN(num_absolute)) return '0';

	// An average can be below one; it has no suffix of its own.
	if (num_absolute < 1) return String(Number(num_value.toFixed(1)));

	const magnitude = Math.min(
		Math.floor(Math.log10(num_absolute) / 3),
		suffixes.length - 1,
	);

	const abbreviation = (num_absolute / 10 ** (magnitude * 3)).toFixed(
		magnitude === 0 ? 0 : 1,
	);

	const trimmed = abbreviation.endsWith('.0')
		? abbreviation.slice(0, -2)
		: abbreviation;

	return `${sign < 0 ? '-' : ''}${trimmed}${suffixes[magnitude]}`;
};

export function money(value: number | null | undefined): string {
	if (!value) return '$0';

	// Most steps cost under a cent; four decimals keeps them apart.
	if (value < 0.0001) return '<$0.0001';

	if (value < 0.01) return `$${value.toFixed(4)}`;

	if (value < 100) return `$${value.toFixed(2)}`;

	return `$${number_crunch(value)}`;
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

export function duration(ms: number | null | undefined): string {
	if (ms === null || ms === undefined) return '—';

	if (ms === 0) return '0';

	if (ms < 1) return '<1ms';

	if (ms < 1_000) return `${Math.round(ms)}ms`;

	if (ms < 60_000)
		return `${(ms / 1_000).toFixed(ms < 10_000 ? 1 : 0)}s`;
	const minutes = Math.floor(ms / 60_000);

	if (minutes < 60)
		return `${minutes}m ${Math.round((ms % 60_000) / 1_000)}s`;

	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function percent(part: number, whole: number): string {
	if (!whole) return '0%';
	const value = (part / whole) * 100;

	return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;
}

export function clock(value: string | null | undefined): string {
	if (!value) return '—';
	const date = new Date(value);

	return Number.isNaN(date.valueOf())
		? value
		: date.toLocaleTimeString([], {
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
			});
}

/** A saved date and time, as lists and details show it: `28 Nov 2026, 11:04`. */
export const date_and_time = (value: string) =>
	new Date(parse_time(value)).toLocaleString(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short',
	});

export function date_time(value: string | null | undefined): string {
	if (!value) return '—';
	const date = new Date(value);

	return Number.isNaN(date.valueOf())
		? value
		: date.toLocaleString([], {
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit',
			});
}

export function relative_time(
	value: string | null | undefined,
	now = Date.now(),
): string {
	if (!value) return '—';
	const elapsed = now - Date.parse(value);

	if (Number.isNaN(elapsed)) return value;

	if (elapsed < 60_000) return observability_copy.just_now;

	if (elapsed < 3_600_000)
		return observability_copy.minutes_ago(
			Math.floor(elapsed / 60_000),
		);

	if (elapsed < 86_400_000)
		return observability_copy.hours_ago(
			Math.floor(elapsed / 3_600_000),
		);

	return observability_copy.days_ago(
		Math.floor(elapsed / 86_400_000),
	);
}

/** Short day label for a YYYY-MM-DD local day. */
/** A `YYYY-MM-DD` day as a local date, so it is labelled as that day. */
export function day_date(day: string): Date {
	const [year, month, date] = day.split('-').map(Number);

	return new Date(year!, month! - 1, date!);
}

export function day_label(day: string): string {
	return day_date(day).toLocaleDateString([], {
		month: 'short',
		day: 'numeric',
	});
}

export function short_id(id: string): string {
	return id.length > 8 ? id.slice(0, 8) : id;
}

/** A ratio with one decimal under 10: 1.4, 46. */
export function ratio(part: number, whole: number): string {
	if (!whole) return '0';
	const value = part / whole;

	return value < 10
		? value.toFixed(1).replace(/\.0$/, '')
		: number_crunch(value);
}

/** mcp__server__tool -> server › tool; other names unchanged. */
export function tool_display_name(name: string): string {
	const match = /^mcp__(.+?)__(.+)$/.exec(name);

	return match ? `${match[1]} › ${match[2]}` : name;
}

function local_day(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');

	return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Adds zero rows for days with no activity, from `since` (or the first
 * row) to today, so the time axis has no gaps.
 */
export function fill_days<T extends { day: string }>(
	rows: readonly T[],
	since: string | null,
	empty: (day: string) => T,
): T[] {
	const first = since ? local_day(new Date(since)) : rows[0]?.day;

	if (!first) return [...rows];
	const by_day = new Map(rows.map((row) => [row.day, row]));
	const [year, month, date] = first.split('-').map(Number);
	const cursor = new Date(year!, month! - 1, date!);
	const today = local_day(new Date());
	const filled: T[] = [];

	for (let guard = 0; guard < 400; guard += 1) {
		const day = local_day(cursor);
		filled.push(by_day.get(day) ?? empty(day));

		if (day >= today) break;
		cursor.setDate(cursor.getDate() + 1);
	}

	return filled;
}
