import type { Membership, Role } from '@werkerai/domain';
import { APIError } from 'better-auth/api';
import {
	parseSetCookieHeader,
	toCookieOptions,
} from 'better-auth/cookies';
import { is_role } from './access.ts';
import type { Auth } from './auth.ts';

/** A cookie Better Auth wants set, for the web app's cookie API. */
export type CookieToSet = {
	name: string;
	value: string;
	options: ReturnType<typeof toCookieOptions> & { path: string };
};

function cookies_from(headers: Headers): CookieToSet[] {
	const set_cookie = headers.get('set-cookie');
	if (!set_cookie) return [];
	return [...parseSetCookieHeader(set_cookie)].map(
		([name, attributes]) => ({
			name,
			value: attributes.value,
			options: {
				...toCookieOptions(attributes),
				path: attributes.path || '/',
			},
		}),
	);
}

/**
 * Signs in with email and password. Returns the session cookies to
 * set, or null when the email and password do not match.
 */
export async function sign_in_email(
	auth: Auth,
	request_headers: Headers,
	input: { email: string; password: string },
) {
	try {
		const { headers } = await auth.api.signInEmail({
			body: { email: input.email, password: input.password },
			headers: request_headers,
			returnHeaders: true,
		});
		return cookies_from(headers);
	} catch (failure) {
		if (failure instanceof APIError) return null;
		throw failure;
	}
}

/** Ends the session; returns the cookies that clear it. */
export async function sign_out(auth: Auth, request_headers: Headers) {
	try {
		const { headers } = await auth.api.signOut({
			headers: request_headers,
			returnHeaders: true,
		});
		return cookies_from(headers);
	} catch (failure) {
		if (failure instanceof APIError) return [];
		throw failure;
	}
}

type MemberRow = { organizationId: string; role: string };
type OrganizationRow = { id: string; name: string };

/** The signed-in user, their active tenant and memberships, or null. */
export async function current_user(auth: Auth, headers: Headers) {
	const session = await auth.api.getSession({ headers });
	if (!session) return null;
	const { adapter } = await auth.$context;
	const members = await adapter.findMany<MemberRow>({
		model: 'member',
		where: [{ field: 'userId', value: session.user.id }],
		sortBy: { field: 'createdAt', direction: 'asc' },
	});
	const organizations = members.length
		? await adapter.findMany<OrganizationRow>({
				model: 'organization',
				where: [
					{
						field: 'id',
						operator: 'in',
						value: members.map((member) => member.organizationId),
					},
				],
			})
		: [];
	const names = new Map(
		organizations.map((organization) => [
			organization.id,
			organization.name,
		]),
	);
	const memberships: Membership[] = members.flatMap((member) =>
		is_role(member.role)
			? [
					{
						tenant_id: member.organizationId,
						tenant_name: names.get(member.organizationId) ?? '',
						role: member.role,
					},
				]
			: [],
	);
	return {
		id: session.user.id,
		email: session.user.email,
		active_tenant_id: session.session.activeOrganizationId ?? null,
		memberships,
	};
}

/**
 * Operator action: makes sure a user exists, then adds them to the
 * tenant with this slug. A new tenant is created with the user as its
 * owner. An existing membership is left as it is.
 */
export async function add_user_to_tenant(
	auth: Auth,
	input: {
		email: string;
		password: string;
		tenant_slug: string;
		role: Role;
	},
) {
	const context = await auth.$context;
	const email = input.email.trim().toLowerCase();
	let user = (await context.internalAdapter.findUserByEmail(email))
		?.user;
	const user_created = !user;
	if (!user) {
		if (!input.password)
			throw new TypeError('A password is required.');
		user = await context.internalAdapter.createUser(
			{ email, name: email, emailVerified: false },
			{ method: 'admin' },
		);
		await context.internalAdapter.linkAccount({
			userId: user.id,
			providerId: 'credential',
			accountId: user.id,
			password: await context.password.hash(input.password),
		});
	}
	const organization = await context.adapter.findOne<OrganizationRow>(
		{
			model: 'organization',
			where: [{ field: 'slug', value: input.tenant_slug }],
		},
	);
	if (!organization) {
		await auth.api.createOrganization({
			body: {
				name: input.tenant_slug,
				slug: input.tenant_slug,
				userId: user.id,
			},
		});
		return { user_created, tenant_created: true, role: 'owner' };
	}
	const existing = await context.adapter.findOne<MemberRow>({
		model: 'member',
		where: [
			{ field: 'organizationId', value: organization.id },
			{ field: 'userId', value: user.id },
		],
	});
	if (existing) {
		return {
			user_created,
			tenant_created: false,
			role: existing.role,
		};
	}
	await auth.api.addMember({
		body: {
			userId: user.id,
			organizationId: organization.id,
			role: input.role,
		},
	});
	return { user_created, tenant_created: false, role: input.role };
}
