import { expect, test } from 'vitest';
import { member_tools_offered } from './factory-team.ts';

test('member tools are offered only when the workspace has them', () => {
	expect(member_tools_offered([], false)).toEqual([]);
	expect(member_tools_offered(['classify'], false)).toEqual([
		'classify',
	]);
	expect(
		member_tools_offered(['classify', 'connection_request'], true),
	).toEqual(['classify', 'shell']);
});
