import { expect, test, vi } from 'vitest';
import { factory_activity } from './activity.js';

test('the team change and threads share one connection, closed when the factory is left', () => {
	const close = vi.fn();
	const sources: EventTarget[] = [];

	class Source extends EventTarget {
		close = close;

		constructor() {
			super();
			sources.push(this);
		}
	}

	vi.stubGlobal('EventSource', Source);

	try {
		const activity = factory_activity('factory-1');
		const seen = vi.fn();
		const first = activity.subscribe(seen);
		const second = activity.subscribe(() => {});

		expect(sources).toHaveLength(1);
		sources[0]?.dispatchEvent(
			new MessageEvent('threads', { data: '[]' }),
		);
		sources[0]?.dispatchEvent(
			new MessageEvent('change', {
				data: '{"change":null,"events":[]}',
			}),
		);
		expect(seen).toHaveBeenLastCalledWith({
			threads: [],
			change: { change: null, events: [] },
			disconnected: false,
		});
		first();
		expect(close).not.toHaveBeenCalled();
		second();
		expect(close).toHaveBeenCalledOnce();
	} finally {
		vi.unstubAllGlobals();
	}
});
