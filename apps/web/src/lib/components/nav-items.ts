import { app_copy } from '#lib/messaging.js';
import HistoryIcon from '@lucide/svelte/icons/history';
import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
import PlusIcon from '@lucide/svelte/icons/plus';
import SettingsIcon from '@lucide/svelte/icons/settings';
import ShieldIcon from '@lucide/svelte/icons/shield';

/** Pages in the signed-in app, shared by the sidebar and palette. */
export const workspace_nav = [
	{ title: app_copy.new, href: '/new', icon: PlusIcon },
	{
		title: app_copy.dashboard,
		href: '/dashboard',
		icon: LayoutDashboardIcon,
	},
	{ title: app_copy.runs, href: '/runs', icon: HistoryIcon },
];

export const settings_nav = {
	title: app_copy.settings,
	href: '/settings',
	icon: SettingsIcon,
};

export const admin_nav = {
	title: app_copy.admin,
	href: '/admin',
	icon: ShieldIcon,
};

/** Account pages; Admin only for roles that configure settings. */
export function account_nav(can_admin: boolean) {
	return can_admin ? [settings_nav, admin_nav] : [settings_nav];
}
