import { InMemoryStreamSessionManager } from '@tmcp/session-manager';

/**
 * Clients from before MCP 2026-07-28 have sessions. Werker keeps nothing
 * in one, as every request carries its key, so a restart loses nothing
 * and nothing builds up.
 */
export const no_sessions = {
	streams: new InMemoryStreamSessionManager(),
	info: {
		getClientInfo: async () => ({ name: 'unknown', version: '0' }),
		setClientInfo: () => {},
		getClientCapabilities: async () => ({}),
		setClientCapabilities: () => {},
		getLogLevel: async () => 'info' as const,
		setLogLevel: () => {},
		getSubscriptions: async (): Promise<string[]> => [],
		addSubscription: () => {},
		removeSubscription: () => {},
		delete: () => {},
	},
};
