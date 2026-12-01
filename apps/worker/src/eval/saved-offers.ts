import {
	connect_database,
	read_master_key,
	resolve_workspace,
} from '@werkerai/core';
import { score_saved_work } from '@werkerai/runtime';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
	saved_offer_cases,
	saved_offers_labelled_at,
} from './saved-offers-cases.ts';

// Scores each labelled request against the workspace's saved work the way
// /new does (one classify@1 yes/no per item) and reports, at the 0.7
// offer bar: right offers, wrong offers, and fits missed.
const { values } = parseArgs({
	options: { workspace: { type: 'string', default: 'workspace-a' } },
});

const db = connect_database(process.env.WERKER_DATABASE_URL);
const master_key = read_master_key(process.env.WERKER_SECRET_KEY);
const bar = 0.7;

try {
	const workspace_id = await resolve_workspace(db, values.workspace);

	if (!workspace_id)
		throw new Error(`Unknown workspace ${values.workspace}`);

	const totals = { right: 0, wrong: 0, missed: 0, input_tokens: 0 };
	const rows = [];

	for (const { request, fits } of saved_offer_cases) {
		const spent = {
			model: '',
			usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
		};

		const { items, probabilities } = await score_saved_work(
			{ db, master_key, workspace_id },
			request,
			spent,
			120_000,
			saved_offers_labelled_at,
		);

		const scored = items.map((item, index) => ({
			name: item.name,
			p: probabilities[index] ?? null,
		}));

		const offered = scored.filter((each) => (each.p ?? 0) >= bar);
		const right = offered.filter((each) => fits.includes(each.name));
		const wrong = offered.filter((each) => !fits.includes(each.name));

		const missed = fits.filter(
			(name) => !offered.some((each) => each.name === name),
		);

		totals.right += right.length;
		totals.wrong += wrong.length;
		totals.missed += missed.length;
		totals.input_tokens += spent.usage.input_tokens;
		rows.push({ request, fits, scored, offered, missed });
		console.log(
			`${wrong.length || missed.length ? 'MISS' : 'ok  '} ${request}\n     offered: ${offered.map((each) => `${each.name} ${each.p?.toFixed(2)}`).join(', ') || '-'}${missed.length ? `\n     missed: ${missed.map((name) => `${name} ${scored.find((each) => each.name === name)?.p?.toFixed(2) ?? '?'}`).join(', ')}` : ''}`,
		);
	}

	const fits_total = saved_offer_cases.reduce(
		(sum, each) => sum + each.fits.length,
		0,
	);

	console.log(
		`\n${saved_offer_cases.length} requests: ${totals.right} right offers, ${totals.wrong} wrong offers, ${totals.missed} of ${fits_total} fits missed; ${totals.input_tokens} classifier input tokens`,
	);
	await mkdir('../../data/evals', { recursive: true });
	await writeFile(
		`../../data/evals/saved-offers-${new Date().toISOString().replaceAll(':', '-')}.json`,
		JSON.stringify({ totals, rows }, null, 2),
	);
} finally {
	await db.close();
}
