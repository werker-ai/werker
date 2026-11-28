import { expect, test } from 'vitest';
import {
	is_secret_key,
	redact_text,
	redact_value,
	redacted,
	summarize_text,
	summary_text,
} from './redact.ts';

test('secret keys are found, token counts are not', () => {
	for (const key of [
		'api_key',
		'apiKey',
		'Authorization',
		'bearer',
		'client_secret',
		'Cookie',
		'password',
		'access_token',
		'token',
	])
		expect(is_secret_key(key), key).toBe(true);

	for (const key of [
		'input_tokens',
		'max_tokens',
		'totalTokens',
		'tokenCount',
		'command',
		'url',
	])
		expect(is_secret_key(key), key).toBe(false);
});

test('values of secret keys are replaced, however deep', () => {
	const value = redact_value({
		url: 'https://api.example.com/search',
		headers: { Authorization: 'abc123def456', accept: 'json' },
		body: [{ api_key: 'k-1234567890', query: 'weather' }],
		usage: { input_tokens: 1200 },
	});

	expect(value).toEqual({
		url: 'https://api.example.com/search',
		headers: { Authorization: redacted, accept: 'json' },
		body: [{ api_key: redacted, query: 'weather' }],
		usage: { input_tokens: 1200 },
	});
});

test('JWTs and provider keys are replaced inside text', () => {
	const jwt =
		'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';

	const text = redact_text(
		`curl -H "x: ${jwt}" sk-proj-abcdefghijklmnopqrstuv ghp_abcdefghijklmnopqrstuvwxyz0123`,
	);

	expect(text).not.toContain('eyJzdWIi');
	expect(text).not.toContain('abcdefghijklmnopqrstuv');
	expect(text).not.toContain('ghp_abc');
	expect(text).toContain('curl');
});

test('GitHub App installation tokens are replaced, in both of GitHub’s formats', () => {
	const classic = 'ghs_16C7e42F292c6912E7710c838347Ae178B4a';

	const stateless =
		'ghs_123456_eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOjEyMzQ1NiwiZXhwIjoxfQ.c2lnbmF0dXJlLXBhcnQtb25l';

	const text = redact_text(`token ${classic} and ${stateless} end`);

	expect(text).not.toContain('16C7e42F');
	expect(text).not.toContain('eyJpc3Mi');
	expect(text).not.toContain('c2lnbmF0');
	expect(text).toContain('end');
});

test('a labelled credential in a command is replaced', () => {
	const text = redact_text(
		'curl -H "Authorization: Bearer s3cr3tvalue99" "https://x.test/?api_key=hunter2222&q=1"',
	);

	expect(text).not.toContain('s3cr3tvalue99');
	expect(text).not.toContain('hunter2222');
	expect(text).toContain('q=1');
});

test('text is cut at its limit with an ellipsis', () => {
	expect(summarize_text('a'.repeat(600), 500)).toBe(
		`${'a'.repeat(500)}…`,
	);
	expect(summarize_text('short', 500)).toBe('short');
	expect(summary_text('b'.repeat(5000), 4000)?.length).toBe(4001);
});

test('nothing gives no summary', () => {
	expect(summary_text(undefined)).toBeNull();
	expect(summary_text(null)).toBeNull();
	expect(summary_text('')).toBeNull();
	expect(summary_text({ a: 1 })).toBe('{"a":1}');
});
