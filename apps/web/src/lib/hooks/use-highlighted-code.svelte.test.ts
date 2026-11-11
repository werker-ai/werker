import { describe, expect, it } from 'vitest';
import { useHighlightedCode } from './use-highlighted-code.svelte.js';

describe('useHighlightedCode', () => {
	it('returns plain lines, then tokens once the highlighter loads', async () => {
		const lines = useHighlightedCode(
			() => 'const a = 1;\nconst b = 2;',
			() => 'ts',
		);

		expect(lines.current).toEqual(['const a = 1;', 'const b = 2;']);
		await expect
			.poll(() => Array.isArray(lines.current[0]), { timeout: 5000 })
			.toBe(true);
		expect(lines.current).toHaveLength(2);
		expect(lines.current[0]).toContainEqual({
			content: 'const',
			class: 'keyword',
		});
	});
});
