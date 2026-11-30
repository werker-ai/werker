/** What someone wants: to use Werker, or to have it hosted. */
export const interests = ['use', 'host'] as const;

export type Interest = (typeof interests)[number];

/** How asking to join ended. */
export type JoinResult = 'joined' | 'closed' | 'failed';

/** How using an emailed link ended. */
export type ConfirmResult = 'done' | 'old_link' | 'failed';
