const api = 'https://api.resend.com';

type Email = {
	from: string;
	to: string;
	subject: string;
	text: string;
	html: string;
};

/** Calls Resend; a failure says its status and never the key or address. */
async function post(
	key: string,
	path: string,
	body?: Email | { email: string },
) {
	const response = await fetch(`${api}${path}`, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${key}`,
			'content-type': 'application/json',
		},
		body: body && JSON.stringify(body),
		redirect: 'error',
		signal: AbortSignal.timeout(15_000),
	});

	await response.body?.cancel();

	if (!response.ok)
		throw new Error(`Resend answered ${response.status}.`);
}

/** Sends one email. */
export const send_email = (key: string, email: Email) =>
	post(key, '/emails', email);

/**
 * Adds an address to a segment. The contact is made first: one that
 * exists is left as it is, so someone who unsubscribed stays so, and
 * adding to the segment decides whether it worked.
 */
export async function add_contact(
	key: string,
	email: string,
	segment_id: string,
) {
	await post(key, '/contacts', { email }).catch(() => {});
	await post(
		key,
		`/contacts/${encodeURIComponent(email)}/segments/${encodeURIComponent(segment_id)}`,
	);
}
