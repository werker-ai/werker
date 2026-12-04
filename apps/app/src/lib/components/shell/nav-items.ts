import { docs_start } from '#lib/docs-site.js';
import {
	admin_copy,
	analytics_copy,
	app_copy,
	audit_copy,
	email_copy,
	factories_copy,
	maps_copy,
	observability_copy,
	retention_copy,
	runs_copy,
	sandboxes_copy,
	scores_copy,
	usage_copy,
} from '#lib/messaging.js';
import ActivityIcon from '@lucide/svelte/icons/activity';
import ArchiveIcon from '@lucide/svelte/icons/archive';
import BookOpenIcon from '@lucide/svelte/icons/book-open';
import BotIcon from '@lucide/svelte/icons/bot';
import BoxIcon from '@lucide/svelte/icons/box';
import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
import ChartLineIcon from '@lucide/svelte/icons/chart-line';
import CircleDollarSignIcon from '@lucide/svelte/icons/circle-dollar-sign';
import ContainerIcon from '@lucide/svelte/icons/container';
import FactoryIcon from '@lucide/svelte/icons/factory';
import FolderIcon from '@lucide/svelte/icons/folder';
import GaugeIcon from '@lucide/svelte/icons/gauge';
import HistoryIcon from '@lucide/svelte/icons/history';
import KeyRoundIcon from '@lucide/svelte/icons/key-round';
import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
import MailIcon from '@lucide/svelte/icons/mail';
import MapIcon from '@lucide/svelte/icons/map';
import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
import PlugIcon from '@lucide/svelte/icons/plug';
import PlusIcon from '@lucide/svelte/icons/plus';
import ScrollTextIcon from '@lucide/svelte/icons/scroll-text';
import SettingsIcon from '@lucide/svelte/icons/settings';
import ShieldIcon from '@lucide/svelte/icons/shield';
import UsersIcon from '@lucide/svelte/icons/users';
import WorkflowIcon from '@lucide/svelte/icons/workflow';
import WrenchIcon from '@lucide/svelte/icons/wrench';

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

/**
 * Admin's sections, each its own page under /admin, in the order the
 * sidebar lists them. `instance`: only instance admins may open it.
 * `wide`: dense data that uses the whole width of the screen.
 */
export const admin_sections = (
	[
		{ slug: 'members', title: admin_copy.members, icon: UsersIcon },
		{
			slug: 'connections',
			title: admin_copy.connections,
			icon: PlugIcon,
		},
		{ slug: 'models', title: admin_copy.models, icon: BoxIcon },
		{ slug: 'roles', title: admin_copy.roles, icon: KeyRoundIcon },
		{
			slug: 'usage',
			title: usage_copy.tab,
			icon: ChartColumnIcon,
			wide: true,
		},
		{
			slug: 'audit',
			title: audit_copy.tab,
			icon: ScrollTextIcon,
			wide: true,
		},
		{
			slug: 'sandboxes',
			title: sandboxes_copy.tab,
			icon: ContainerIcon,
			instance: true,
		},
		{
			slug: 'email',
			title: email_copy.tab,
			icon: MailIcon,
			instance: true,
		},
		{
			slug: 'analytics',
			title: analytics_copy.tab,
			icon: ChartLineIcon,
			instance: true,
			wide: true,
		},
		{
			slug: 'retention',
			title: retention_copy.tab,
			icon: ArchiveIcon,
			instance: true,
		},
	] as const
).map((section) => ({
	instance: false,
	wide: false,
	...section,
	href: `/admin/${section.slug}`,
}));

export type AdminSlug = (typeof admin_sections)[number]['slug'];

/** The Admin sections someone may open. */
export function admin_nav_sections(instance_admin: boolean) {
	return admin_sections.filter(
		(section) => instance_admin || !section.instance,
	);
}

/**
 * Observability's sections, each its own page under /observability.
 */
export const observability_sections = (
	[
		{
			slug: 'overview',
			title: observability_copy.tab_overview,
			icon: LayoutDashboardIcon,
		},
		{
			slug: 'runs',
			title: observability_copy.tab_runs,
			icon: HistoryIcon,
		},
		{
			slug: 'tools',
			title: observability_copy.tab_tools,
			icon: WrenchIcon,
		},
		{
			slug: 'costs',
			title: observability_copy.tab_costs,
			icon: CircleDollarSignIcon,
		},
		{ slug: 'scores', title: scores_copy.tab, icon: GaugeIcon },
	] as const
).map((section) => ({
	...section,
	href: `/observability/${section.slug}`,
}));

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
