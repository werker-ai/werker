import { describe, expect, it } from 'vitest';
import { is_apple, shortcut_label } from './shortcut.js';

describe('shortcut labels', () => {
	it('uses ⌘ on Apple devices and Ctrl elsewhere', () => {
		const mac =
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15';

		const linux =
			'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36';

		expect(is_apple(mac)).toBe(true);
		expect(is_apple(linux)).toBe(false);
		expect(is_apple(null)).toBe(false);
		expect(shortcut_label(true)('K')).toBe('⌘K');
		expect(shortcut_label(false)('K')).toBe('Ctrl K');
	});
});
