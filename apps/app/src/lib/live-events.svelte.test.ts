import { expect, test, vi } from 'vitest';
import { live_events } from './live-events.ts';

class Source extends EventTarget {
	static opened: Source[] = [];
	close = vi.fn();
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;

	constructor(readonly url: string) {
		super();
		Source.opened.push(this);
	}
}

function stubbed<T>(run: () => T) {
	Source.opened = [];
	vi.stubGlobal('EventSource', Source);

	try {
		return run();
	} finally {
		vi.unstubAllGlobals();
	}
}

test('one connection for every subscriber, closed with the last', () => {
	stubbed(() => {
		const events = live_events<{ thread: { subject: string } }>(
			'/room/activity',
			['thread'],
		);

		expect(Source.opened).toHaveLength(0);

		const first = events.subscribe(() => {});
		const second = events.subscribe(() => {});
		const [source] = Source.opened;

		expect(Source.opened).toHaveLength(1);
		expect(source?.url).toBe('/room/activity');

		first();
		expect(source?.close).not.toHaveBeenCalled();
		second();
		expect(source?.close).toHaveBeenCalledOnce();
	});
});

test('keeps the latest value of each event and whether it is connected', () => {
	stubbed(() => {
		const seen = vi.fn();

		const stop = live_events<{ thread: { subject: string } }>(
			'/room/activity',
			['thread'],
		).subscribe(seen);

		const [source] = Source.opened;

		expect(seen).toHaveBeenLastCalledWith({ connected: false });

		source?.dispatchEvent(
			new MessageEvent('thread', { data: '{"subject":"Launch"}' }),
		);
		expect(seen).toHaveBeenLastCalledWith({
			thread: { subject: 'Launch' },
			connected: true,
		});

		source?.onerror?.();
		expect(seen).toHaveBeenLastCalledWith({
			thread: { subject: 'Launch' },
			connected: false,
		});

		stop();
	});
});
