import type { Auth } from '@werkerai/auth';
import type { Membership } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';

const set_tenant_name = vi.hoisted(() => vi.fn());

vi.mock('@werkerai/auth', async (original) => ({
	...(await original<typeof import('@werkerai/auth')>()),
	set_tenant_name,
}));

import { rename_tenant } from './access.ts';

// SAFETY: set_tenant_name is mocked, so auth is only handed on.
const auth = {} as Auth;

const actor = (change: Partial<Membership> = {}): Membership => ({
	tenant_id: 'tenant-a',
	tenant_name: 'One',
	role: 'admin',
	...change,
});

beforeEach(() => {
	vi.clearAllMocks();
});

test("the name is trimmed and saved in the actor's own tenant", async () => {
	expect(await rename_tenant(auth, actor(), ' Acme ')).toBe('Acme');
	expect(set_tenant_name).toHaveBeenCalledExactlyOnceWith(
		auth,
		'tenant-a',
		'Acme',
	);
});

test('a role without configure:settings cannot rename it', async () => {
	const stopped = actor({
		overrides: [{ permission: 'configure:settings', allowed: false }],
	});

	for (const refused of [actor({ role: 'member' }), stopped])
		await expect(
			rename_tenant(auth, refused, 'Acme'),
		).rejects.toThrow('You cannot change the name.');
	expect(set_tenant_name).not.toHaveBeenCalled();
});

test('an empty or long name is refused', async () => {
	for (const name of ['  ', 'a'.repeat(61)])
		await expect(rename_tenant(auth, actor(), name)).rejects.toThrow(
			TypeError,
		);
	expect(set_tenant_name).not.toHaveBeenCalled();
});
