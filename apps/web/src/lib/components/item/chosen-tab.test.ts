import { expect, test } from 'vitest';
import { chosen_tab, tab_address } from './chosen-tab.ts';

const tabs = [
	{ value: 'overview', label: 'Overview' },
	{ value: 'setup', label: 'Setup' },
];

test('the address picks the tab, and an unknown one shows the first', () => {
	expect(chosen_tab(tabs, 'setup')).toBe('setup');
	expect(chosen_tab(tabs, 'nothing')).toBe('overview');
	expect(chosen_tab(tabs, null)).toBe('overview');
});

test('the first tab has the plain address, and other parameters stay', () => {
	const address = 'https://example.com/agents/1?tab=setup&a=b';

	expect(tab_address(tabs, address, 'overview').search).toBe('?a=b');
	expect(tab_address(tabs, address, 'setup').search).toBe(
		'?tab=setup&a=b',
	);
});
