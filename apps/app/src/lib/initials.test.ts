import { expect, it } from 'vitest';
import { initials } from './initials.js';

it('uses the first letters of the first two words', () => {
	expect(initials('workspace-a')).toBe('WA');
	expect(initials('Acme Corp Ltd')).toBe('AC');
	expect(initials('werker')).toBe('WE');
	expect(initials('')).toBe('');
});
