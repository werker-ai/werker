import { expect, test } from 'vitest';
import {
	workspace_name_length,
	workspace_name_problem,
} from './workspace-name.ts';

test('a name has to say something and fit', () => {
	expect(workspace_name_problem(' Acme ')).toBeNull();
	expect(workspace_name_problem('  ')).toBe('Enter a name.');

	const longest = 'a'.repeat(workspace_name_length);

	expect(workspace_name_problem(` ${longest} `)).toBeNull();
	expect(workspace_name_problem(`${longest}a`)).toBe(
		'Keep the name to 60 characters.',
	);
});
