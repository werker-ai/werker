import type { Membership } from '@werkerai/domain';

declare global {
	namespace App {
		interface Locals {
			/** The signed-in user, or null. Set by hooks.server.ts. */
			user: {
				id: string;
				email: string;
				/** The tenant the session last switched to, if any. */
				active_tenant_id: string | null;
				memberships: Membership[];
			} | null;
		}
	}
}

export {};
