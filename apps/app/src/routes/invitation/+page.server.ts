import { audit } from '#lib/server/audit.js';
import { connection, db } from '#lib/server/db.js';
import { fail, redirect } from '@sveltejs/kit';
import {
	accept_invitation,
	preview_invitation,
} from '@werkerai/core';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({
	url,
	locals,
	setHeaders: set_headers,
}) => {
	set_headers({
		'cache-control': 'no-store',
		'referrer-policy': 'strict-origin',
	});
	const token = url.searchParams.get('token');

	return {
		invitation: token
			? await preview_invitation(connection().pool, token)
			: null,
		signed_in: locals.user?.email,
	};
};

export const actions: Actions = {
	default: async ({ request, url, locals }) => {
		const { pool, auth } = connection();
		const password = (await request.formData()).get('password');

		try {
			const joined = await accept_invitation(
				pool,
				db,
				auth,
				url.searchParams.get('token') ?? '',
				locals.user?.id ?? null,
				password instanceof File ? '' : (password ?? ''),
			);

			await audit(joined.workspace_id, {
				action: 'member.added',
				message: `${joined.email} accepted an invitation.`,
				entities: [
					{
						type: 'member',
						id: joined.email,
						label: joined.email,
						role: 'primary',
					},
				],
			});
		} catch (cause) {
			if (cause instanceof TypeError)
				return fail(400, { problem: cause.message });
			throw cause;
		}

		redirect(303, locals.user ? '/new' : '/sign-in');
	},
};
