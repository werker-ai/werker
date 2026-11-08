import { expect, test } from 'vitest';
import { GET } from './+server';

test('reports that the application process is responding', async () => {
	const response = GET();

	expect(response.status).toBe(200);
	expect(response.headers.get('content-type')).toContain(
		'application/json',
	);
	expect(await response.json()).toEqual({ status: 'ok' });
});
