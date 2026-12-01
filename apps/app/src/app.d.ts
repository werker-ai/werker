import type { Membership } from '@werkerai/domain';

declare global {
	namespace App {
		interface Locals {
			/** The signed-in user, or null. Set by hooks.server.ts. */
			user: {
				id: string;
				email: string;
				/** Above every workspace: sets what the whole instance shares. */
				instance_admin: boolean;
				/** Their role in their workspace; null when they are in none. */
				membership: Membership | null;
			} | null;
		}
	}
}

export {};
