import { membership_key } from '#lib/load-keys.js';
import { redirect } from '@sveltejs/kit';
import { has_permission, known_time_zone } from '@werkerai/core';
import { is_apple } from '@werkerai/ui/shortcut';
import { time_zone_cookie } from '#lib/time-zone.js';
import type { LayoutServerLoad } from './$types';

const known_zone = (zone: string | undefined) =>
	zone && known_time_zone(zone) === zone ? zone : null;

export const load: LayoutServerLoad = ({
	locals,
	url,
	request,
	cookies,
	depends,
}) => {
	depends(membership_key);

	if (!locals.user) {
		redirect(
			303,
			`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`,
		);
	}

	const { membership } = locals.user;

	return {
		email: locals.user.email,
		membership,
		// Admin shows workspace settings to a workspace's admins, and the
		// instance's (Sandboxes) to instance admins.
		can_admin:
			has_permission(membership, 'configure:settings') ||
			locals.user.instance_admin,
		instance_admin: locals.user.instance_admin,
		// A run's page shows its audit events to those who may read the log.
		can_view_audit: has_permission(membership, 'view:audit'),
		run_permissions: {
			stop: has_permission(membership, 'update:run'),
			archive: has_permission(membership, 'delete:run'),
			delete_project: has_permission(membership, 'delete:run'),
			run_agent: has_permission(membership, 'run:agent'),
			run_workflow: has_permission(membership, 'run:workflow'),
		},
		// Changing saved agents and workflows, their schedules and
		// equipment.
		edit_permissions: {
			agent: has_permission(membership, 'update:agent'),
			workflow: has_permission(membership, 'update:workflow'),
		},
		// Deleting a factory and its agents.
		delete_permissions: {
			agent: has_permission(membership, 'delete:agent'),
			workflow: has_permission(membership, 'delete:workflow'),
		},
		// The viewer's time zone, as their browser last set it, so a page
		// rendered here shows days as theirs (lib/time-zone.ts).
		time_zone: known_zone(cookies.get(time_zone_cookie)),
		// For shortcut labels: ⌘ on Apple devices, Ctrl elsewhere.
		apple: is_apple(request.headers.get('user-agent')),
	};
};
