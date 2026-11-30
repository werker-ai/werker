/**
 * A stand-in EventSource. `emit('/runs/x/events', 'run-event', data)`
 * sends to every open stream on that path, and replays what was sent
 * to one opened later, as the server does.
 */
const open = new Set<FakeEventSource>();
const sent = new Map<string, { kind: string; text: string }[]>();

const path_of = (url: string) =>
	new URL(url, location.origin).pathname;

class FakeEventSource extends EventTarget {
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onmessage: ((event: MessageEvent<string>) => void) | null = null;

	constructor(readonly url: string) {
		super();
		open.add(this);
		queueMicrotask(() => {
			this.onopen?.();
			this.dispatchEvent(new Event('open'));

			for (const { kind, text } of sent.get(path_of(this.url)) ?? [])
				this.send(kind, text);
		});
	}

	send(kind: string, text: string) {
		const event = new MessageEvent<string>(kind, { data: text });
		this.dispatchEvent(event);

		if (kind === 'message') this.onmessage?.(event);
	}

	close() {
		open.delete(this);
	}
}

/** Sends a server event, as JSON. */
export const emit = <Data>(
	path: string,
	kind: string,
	data: Data,
) => {
	const text = JSON.stringify(data);
	sent.set(path, [...(sent.get(path) ?? []), { kind, text }]);

	for (const source of open)
		if (path_of(source.url) === path) source.send(kind, text);
};

/** Drops what was sent to a path, so a stream opened later starts empty. */
export const forget = (path: string) => {
	sent.delete(path);
};

export const install_events = () => {
	Object.assign(window, { EventSource: FakeEventSource });
};
