import {
	add_user_to_tenant,
	connect_auth,
	connect_database,
	is_role,
	record_system_action,
} from '@werkerai/core';
import { parseArgs } from 'node:util';

// Operator action: adds a user (if new) to a tenant with a role. A
// tenant that does not exist yet is created with the user as owner.
// The password is read from the environment variable named by
// --password-env and is never printed; Better Auth stores its hash.
const { values } = parseArgs({
	options: {
		email: { type: 'string' },
		tenant: { type: 'string', default: 'tenant-a' },
		role: { type: 'string', default: 'owner' },
		'password-env': {
			type: 'string',
			default: 'WERKER_USER_PASSWORD',
		},
	},
});

if (!values.email) throw new Error('--email is required');

if (!is_role(values.role))
	throw new Error(`Unknown role ${values.role}`);

const password = process.env[values['password-env']] ?? '';

const { auth, close } = connect_auth({
	url: process.env.WERKER_AUTH_DATABASE_URL,
	secret: process.env.WERKER_AUTH_SECRET,
});

try {
	const result = await add_user_to_tenant(auth, {
		email: values.email,
		password,
		tenant_slug: values.tenant,
		role: values.role,
	});

	// Only a membership this added: never the password.
	if (result.member_added && result.tenant_id) {
		const db = connect_database(process.env.WERKER_DATABASE_URL);

		try {
			await record_system_action(db, result.tenant_id, {
				action: 'member.added',
				message: `Added ${values.email} as ${result.role}.`,
				entities: [
					{
						type: 'member',
						id: values.email,
						label: values.email,
						role: 'primary',
					},
				],
				data: {
					role: result.role,
					user_created: result.user_created,
					tenant_created: result.tenant_created,
					script: 'add-user',
				},
			});
		} finally {
			await db.close();
		}
	}

	console.log(
		[
			result.user_created ? 'created user' : 'existing user',
			values.email,
			result.tenant_created ? 'in new tenant' : 'in tenant',
			values.tenant,
			'as',
			result.role,
			result.instance_admin ? '(instance admin)' : '',
		]
			.join(' ')
			.trim(),
	);
} finally {
	await close();
}
