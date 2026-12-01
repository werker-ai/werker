import { expect, test, vi } from 'vitest';
import { run_script, type ScriptRequest } from './run.ts';
import { ScriptsBusy, take_slot } from './slots.ts';

const run = (code: string, more: Partial<ScriptRequest> = {}) =>
	run_script({
		code,
		owner: 'ada',
		functions: ['runs.list'],
		call: async (_name, input) => input,
		...more,
	});

test('a script calls what it may and gives back a value', async () => {
	const call = vi.fn(async () => ({ rows: [{ id: 1 }, { id: 2 }] }));

	expect(
		await run(
			'const { rows } = await tools.runs_list({ page: 1 }); text("read"); return rows.length',
			{ call },
		),
	).toEqual({ ok: true, value: 2, output: ['read'] });
	expect(call).toHaveBeenCalledExactlyOnceWith('runs.list', {
		page: 1,
	});
});

test('a call with nothing is a call with an empty input', async () => {
	expect(await run('return await tools.runs_list()')).toMatchObject({
		value: {},
	});
});

test('what a function refuses is an error the script can catch', async () => {
	const call = async () => {
		throw new Error('This API key only reads.');
	};

	expect(
		await run(
			'try { await tools.runs_list() } catch (e) { return e.message }',
			{ call },
		),
	).toMatchObject({ ok: true, value: 'This API key only reads.' });
	expect(
		await run('await tools.runs_list()', { call }),
	).toMatchObject({ ok: false, error: 'This API key only reads.' });
});

test('a function it was not given is not there', async () => {
	const call = vi.fn();

	expect(
		await run('return await tools.runs_cancel({})', { call }),
	).toMatchObject({ ok: false });
	expect(call).not.toHaveBeenCalled();
});

test('a script has no network, files, process or modules', async () => {
	expect(
		await run(
			'return [typeof fetch, typeof process, typeof require, typeof WebAssembly, typeof setTimeout]',
		),
	).toMatchObject({
		value: Array.from({ length: 5 }, () => 'undefined'),
	});
	expect(await run('return await import("node:fs")')).toMatchObject({
		ok: false,
	});
});

test('a script that never awaits is stopped at its deadline', async () => {
	const started = Date.now();

	expect(
		await run('while (true) {}', { timeout_ms: 1500 }),
	).toMatchObject({
		ok: false,
		error: expect.stringContaining('1.5 seconds'),
	});
	expect(Date.now() - started).toBeLessThan(5000);
});

test('a script that uses too much memory fails by itself', async () => {
	expect(
		await run(
			'const a = []; while (true) a.push("x".repeat(1e6) + a.length)',
			{
				timeout_ms: 20_000,
			},
		),
	).toMatchObject({ ok: false });
}, 25_000);

test('a script may make only so many calls', async () => {
	expect(
		await run(
			'for (let i = 0; i < 51; i++) await tools.runs_list({ i }); return "all"',
		),
	).toMatchObject({
		ok: false,
		error: expect.stringContaining('at most 50'),
	});
});

test('a script too long to read is not run', async () => {
	expect(await run(`// ${'x'.repeat(50_000)}`)).toMatchObject({
		ok: false,
		error: expect.stringContaining('at most 50000'),
	});
});

test('a script is stopped when whoever asked has gone, and starts nothing more', async () => {
	const leaving = new AbortController();

	const call = vi.fn(async () => {
		leaving.abort();

		return null;
	});

	expect(
		await run(
			'await tools.runs_list(); await tools.runs_list(); return "done"',
			{ call, signal: leaving.signal },
		),
	).toMatchObject({ ok: false, error: 'The script was stopped.' });
	expect(call).toHaveBeenCalledOnce();
});

test('one person cannot hold every place, and a place is given back', async () => {
	const held = [take_slot('bo'), take_slot('bo')];

	expect(() => take_slot('bo')).toThrow(ScriptsBusy);
	held.push(take_slot('cy'), take_slot('cy'));
	await expect(run('return 1')).rejects.toThrow(ScriptsBusy);

	for (const give_back of held) give_back();
	expect(await run('return 1')).toMatchObject({ value: 1 });
});

test('scripts do not see each other', async () => {
	await run('globalThis.left = 1; store("left", 1); return 1');
	expect(
		await run('return [typeof left, load("left") ?? null]'),
	).toMatchObject({ value: ['undefined', null] });
});
