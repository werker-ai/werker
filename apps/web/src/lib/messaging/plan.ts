import type {
	AbilityId,
	NeedState,
	PlanSchedule,
} from '@werkerai/domain';

import { schedule_copy } from './schedule.ts';

const two_digits = (value: number) => String(value).padStart(2, '0');

const ability_labels = {
	code: 'Code',
	ask_user: 'Asking you',
	classify: 'A classifier',
	shell: 'A sandbox to run commands in',
	files: 'Files kept from the sandbox',
	web: 'Web access',
	provider_api: 'A model provider, from the sandbox',
	http_service: 'A connected service',
	mcp_service: 'A connected MCP server',
	github_git: 'A GitHub repository',
	team: 'A team',
	standing_input: 'Remembering an answer for later runs',
	memory: 'Keeping data between runs',
	file_input: 'A file you upload',
	delivery: 'Sending the result somewhere',
	web_search: 'Web search',
} satisfies Record<AbilityId, string>;

const part_labels = new Map<string, string>([
	...Object.entries(ability_labels),
	['event', 'Starting when something happens'],
	['other', 'Something else'],
]);

const sandbox_admin =
	'An instance admin sets this in Admin, under Sandboxes.';

/** What a generated plan asked of the platform, on the run it made. */
export const plan_copy = {
	title: 'Plan',
	schedule: (schedule: PlanSchedule) => {
		const time = `${two_digits(schedule.hour)}:${two_digits(schedule.minute)}`;

		if (schedule.every === 'hour')
			return `Runs every hour at ${two_digits(schedule.minute)} minutes past.`;

		if (schedule.every === 'day')
			return `Runs every day at ${time} (${schedule.time_zone}).`;

		return `Runs every ${schedule_copy.weekdays[schedule.weekday] ?? 'week'} at ${time} (${schedule.time_zone}).`;
	},
	schedule_on: 'The schedule is on.',
	schedule_off:
		'The schedule is saved but off, because something it needs is not ready.',
	schedule_link: 'Change it',
	needs: 'Needs',
	need: (need: NeedState) => {
		const label = ability_labels[need.ability];

		if (need.hosts.length)
			return `${label}: ${need.hosts.join(', ')}`;

		if (need.service) return `${label}: ${need.service}`;

		return label;
	},
	missing: {
		sandbox: () => `No sandbox is set up. ${sandbox_admin}`,
		network: () => `The sandbox has no network. ${sandbox_admin}`,
		hosts: () =>
			`The sandbox network does not allow all of these sites. ${sandbox_admin}`,
		keys: () =>
			`Hosted sandboxes (Daytona, Docker cloud) cannot use saved keys or Git. That needs your own Docker host. ${sandbox_admin}`,
		classifier: () =>
			'No classifier is connected. Connect OpenAI or TypeSafe in Admin, under Connections.',
		connection: (need: NeedState) =>
			need.service
				? `${need.service} is not connected. Connect it in Admin, under Connections.`
				: 'That connection is not saved here.',
	} satisfies Record<
		NonNullable<NeedState['missing']>,
		(need: NeedState) => string
	>,
	sandbox_image:
		'The sandbox starts from this image, picked for what the work uses.',
	unsupported: 'Not supported yet',
	part: (part: string) => part_labels.get(part) ?? part,
} as const;
