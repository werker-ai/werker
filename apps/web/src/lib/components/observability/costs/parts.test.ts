import { expect, test } from 'vitest';
import { calls, part_text, priced, seconds } from './parts.ts';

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
