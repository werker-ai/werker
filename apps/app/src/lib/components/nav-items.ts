import { docs_start } from '#lib/docs-site.js';
import {
	app_copy,
	factories_copy,
	maps_copy,
	observability_copy,
	runs_copy,
} from '#lib/messaging.js';
import ActivityIcon from '@lucide/svelte/icons/activity';
import BookOpenIcon from '@lucide/svelte/icons/book-open';
import BotIcon from '@lucide/svelte/icons/bot';
import FactoryIcon from '@lucide/svelte/icons/factory';
import FolderIcon from '@lucide/svelte/icons/folder';
import HistoryIcon from '@lucide/svelte/icons/history';
import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
import MapIcon from '@lucide/svelte/icons/map';
import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
import PlusIcon from '@lucide/svelte/icons/plus';
import SettingsIcon from '@lucide/svelte/icons/settings';
import ShieldIcon from '@lucide/svelte/icons/shield';
import WorkflowIcon from '@lucide/svelte/icons/workflow';

/** Pages in the signed-in app, shared by the sidebar and palette. */
export const workspace_nav = [
	{ title: app_copy.new, href: '/new', icon: PlusIcon },
	{
		title: app_copy.dashboard,
		href: '/dashboard',
		icon: LayoutDashboardIcon,
	},
	{ title: app_copy.runs, href: '/runs', icon: HistoryIcon },
	{
		title: runs_copy.decisions,
		href: '/decisions',
		icon: MessageCircleQuestionMarkIcon,
	},
	{
		title: app_copy.workflows,
		href: '/workflows',
		icon: WorkflowIcon,
	},
	{ title: app_copy.agents, href: '/agents', icon: BotIcon },
	{
		title: factories_copy.title,
		href: '/factories',
		icon: FactoryIcon,
	},
	{ title: app_copy.files, href: '/projects', icon: FolderIcon },
	{
		title: observability_copy.nav,
		href: '/observability',
		icon: ActivityIcon,
	},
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

/** Werker's docs, on its public site: they open in a new tab. */
export const docs_link = {
	title: app_copy.docs,
	href: docs_start,
	icon: BookOpenIcon,
};

/** Pages that explain Werker, not ones that hold the workspace's work. */
export const help_nav = [
	{ title: maps_copy.nav, href: '/how-it-works', icon: MapIcon },
];

/** Account pages; Admin only for roles that configure settings. */
export function account_nav(can_admin: boolean) {
	return can_admin ? [settings_nav, admin_nav] : [settings_nav];
}
