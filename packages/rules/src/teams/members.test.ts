import { expect, test } from 'vitest';
import { member_tools_offered } from './members.ts';

test('member tools are offered only when the workspace has them', () => {
	expect(member_tools_offered([], false)).toEqual([]);
	expect(member_tools_offered(['classify'], false)).toEqual([
		'classify',
	]);
	expect(
		member_tools_offered(
			['classify', 'connection_request', 'open_room'],
			true,
		),
	).toEqual(['classify', 'shell', 'connection_request']);
});
