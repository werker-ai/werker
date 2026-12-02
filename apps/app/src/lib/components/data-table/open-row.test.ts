import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cancel_preload, preload_row } from './open-row.ts';

const navigation = vi.hoisted(() => ({
	preloadData: vi.fn(() => Promise.resolve()),
	goto: vi.fn(),
}));

vi.mock('$app/navigation', () => navigation);

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
	vi.useRealTimers();
	navigation.preloadData.mockClear();
});

test('a row the pointer rests on starts loading its page', () => {
	preload_row('/runs/1');
	vi.advanceTimersByTime(20);
	expect(navigation.preloadData).toHaveBeenCalledExactlyOnceWith(
		'/runs/1',
	);
});

test('passing over rows loads only the one the pointer stops on', () => {
	preload_row('/runs/1');
	preload_row('/runs/2');
	vi.advanceTimersByTime(20);
	expect(navigation.preloadData).toHaveBeenCalledExactlyOnceWith(
		'/runs/2',
	);

	preload_row('/runs/3');
	cancel_preload();
	vi.advanceTimersByTime(20);
	expect(navigation.preloadData).toHaveBeenCalledTimes(1);
});
