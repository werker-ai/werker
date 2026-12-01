const weekdays = [
	'Sunday',
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
] as const;

const two = (value: number) => String(value).padStart(2, '0');

export const schedule_copy = {
	title: 'Schedule',
	description:
		'Run this by itself every hour, day or week. Scheduled runs use the saved version as it is at that time.',
	every: 'Runs every',
	every_label: { hour: 'Hour', day: 'Day', week: 'Week' },
	weekday: 'On',
	weekdays,
	/** When a schedule repeats, in words: "every Monday at 09:00". */
	repeats: (schedule: {
		every: 'hour' | 'day' | 'week';
		minute: number;
		hour: number;
		weekday: number;
	}) => {
		if (schedule.every === 'hour')
			return `every hour at ${two(schedule.minute)} minutes past`;

		const time = `${two(schedule.hour)}:${two(schedule.minute)}`;

		return schedule.every === 'day'
			? `every day at ${time}`
			: `every ${weekdays[schedule.weekday] ?? 'week'} at ${time}`;
	},
	time: 'At',
	minute: 'Minutes past',
	model: 'Model',
	time_zone: (zone: string) => `Times are in ${zone}.`,
	enabled: 'Schedule is on',
	next: 'Next run',
	last: 'Last run',
	paused: 'Off',
	last_error: 'The last scheduled run could not start',
	save: 'Save schedule',
	saving: 'Saving…',
	remove: 'Remove schedule',
	removing: 'Removing…',
	choose_model: 'Choose a model this workspace can run.',
} as const;
