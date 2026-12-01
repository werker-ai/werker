/** What someone wants: to use Werker, or to have it hosted. */
export const interests = ['use', 'host'] as const;

export type Interest = (typeof interests)[number];

/** How asking to join ended. */
export type JoinResult = 'joined' | 'closed' | 'failed';

/** How using an emailed link ended. */
export type ConfirmResult = 'done' | 'old_link' | 'closed' | 'failed';

/** How long an emailed link works. */
export const link_days = 7;

const hash_start = '#confirm=';

/** The end of an emailed link: the landing page opens its dialog on it. */
export const link_hash = (token: string) => `${hash_start}${token}`;

/** The token in a page's hash; null when there is none. */
export const token_in = (hash: string) =>
	hash.startsWith(hash_start) && hash.length > hash_start.length
		? hash.slice(hash_start.length)
		: null;
