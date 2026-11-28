import { expect, test } from 'vitest';
import {
	calls,
	part_text,
	priced,
	row_name,
	seconds,
} from './parts.ts';

test('a part reads as money, or as its amount when nothing was priced', () => {
	expect(part_text(0.5, true, '738 s')).toBe('$0.50');
	// None of it had a price.
	expect(part_text(0, false, '39 calls')).toBe(
		'39 calls · no price set',
	);
	// Only some of it had a price.
	expect(part_text(0.02, false, '39 calls')).toBe('$0.02*');
	// Nothing used at all.
	expect(part_text(0, true, null)).toBe('$0');
});

test('amounts are left out when there are none', () => {
	expect(seconds({ sandbox_seconds: 737.6 })).toBe('738 s');
	expect(seconds({ sandbox_seconds: 0 })).toBeNull();
	expect(calls({ service_calls: 39 })).toBe('39 calls');
	expect(calls({ service_calls: 0 })).toBeNull();
});

test('a cost is priced only when both parts were', () => {
	expect(
		priced({ sandbox_complete: true, service_complete: true }),
	).toBe(true);
	expect(
		priced({ sandbox_complete: true, service_complete: false }),
	).toBe(false);
});

test('a deleted factory’s costs are named as deleted, not by a bare ID', () => {
	expect(
		row_name({ kind: 'factory', name: '1a2b3c4d', missing: true }),
	).toBe('Deleted factory');
	expect(
		row_name({ kind: 'factory', name: 'Shop', missing: false }),
	).toBe('Shop');
	expect(
		row_name({ kind: 'workflow', name: '1a2b3c4d', missing: true }),
	).toBe('1a2b3c4d');
});
