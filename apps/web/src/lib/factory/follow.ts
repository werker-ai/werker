/**
 * Whether a room's feed follows new content like a chat: it does when
 * the person is at the bottom, or within `slack` pixels of it, and
 * leaves them where they are once they have scrolled up to read.
 */
export function near_bottom(
	view: {
		scroll_top: number;
		scroll_height: number;
		client_height: number;
	},
	slack = 80,
) {
	return (
		view.scroll_height - view.scroll_top - view.client_height <= slack
	);
}
