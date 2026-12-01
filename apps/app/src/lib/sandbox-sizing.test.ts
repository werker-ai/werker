import { expect, test } from 'vitest';
import { sandboxes_that_fit } from './sandbox-sizing.ts';

test('divides the host memory, less a margin, by each sandbox', () => {
	expect(sandboxes_that_fit(8192, 512)).toBe(14);
	expect(sandboxes_that_fit(1024, 2048)).toBe(1);
});

test('is unknown without both numbers', () => {
	expect(sandboxes_that_fit(null, 512)).toBeNull();
	expect(sandboxes_that_fit(8192, 0)).toBeNull();
	expect(sandboxes_that_fit(8192, Number.NaN)).toBeNull();
});
