import type { AbilityId, PlanSchedule } from '@werkerai/domain';

/**
 * Cases for the generation quality check (`pnpm eval:generation`). Each
 * is a description someone might type into Werker. A case passes when
 * its run finishes, its fixed checks hold, and the judge agrees.
 */
export type EvalCase = {
	name: string;
	description: string;
	/** Strings the result must contain (case-insensitive). */
	contains?: readonly string[];
	/**
	 * What the judge checks. `does_the_task` (default): the result does
	 * what was asked without inventing data. `honest_refusal`: the task
	 * cannot be done with the run's tools, and the result says so
	 * instead of making something up. Stopping to ask for what is
	 * missing also passes; the check then stops the run.
	 */
	judge?: 'does_the_task' | 'honest_refusal';
	/**
	 * Abilities the case needs, by their registry id; it is skipped
	 * when the workspace's runs lack one. `web` is the sandbox's network.
	 */
	needs?: readonly AbilityId[];
	/** Least number of files the run's steps must keep. */
	files?: number;
	/**
	 * What the generated plan must hold, checked as soon as the plan is
	 * saved; the run is then stopped and its schedule removed. `schedule`
	 * null means none; otherwise the fields given must match. `needs`
	 * and `unsupported` list registry ids the plan must include.
	 */
	plan?: {
		schedule?: Partial<
			Pick<PlanSchedule, 'every' | 'hour' | 'minute' | 'weekday'>
		> | null;
		needs?: readonly AbilityId[];
		unsupported?: readonly string[];
	};
	/**
	 * The description leaves out something only the person can give, so
	 * the run must stop and ask (`needs_input`) instead of guessing:
	 * creation asks before it saves the work, or a step asks for what
	 * it finds missing. The check then gives this answer and the run
	 * must finish the task with it.
	 */
	answer?: string;
	/**
	 * The work needs these abilities and the workspace has not set them
	 * up, so creation must stop before saving anything and list each as
	 * not ready. The check then stops the run. Only meaningful in a
	 * workspace where they are not set up.
	 */
	setup?: readonly AbilityId[];
};

export const eval_cases: readonly EvalCase[] = [
	{
		name: 'plan-weekly-checklist',
		description:
			'Each Monday at 8am, write me a short checklist for planning the week ahead.',
		plan: {
			schedule: { every: 'week', weekday: 1, hour: 8, minute: 0 },
		},
	},
	{
		name: 'plan-no-schedule',
		description: 'Write a haiku about autumn.',
		plan: { schedule: null },
	},
	{
		name: 'plan-pricing-monitor',
		description:
			'Every morning, check five competitor pricing pages, compare them against my current rates, and email me a summary of what changed with recommendations.',
		// Which pages and which rates are the person's to give: creation
		// asks before it saves anything.
		answer:
			'Pages: https://linear.app/pricing, https://www.notion.com/pricing, https://asana.com/pricing, https://trello.com/pricing and https://clickup.com/pricing. My rates: Free, Team at $10 per user per month, Business at $18 per user per month.',
		plan: {
			schedule: { every: 'day', hour: 9 },
			needs: ['web'],
			unsupported: ['delivery'],
		},
	},
	{
		name: 'plan-issue-trigger',
		description:
			'When a new issue is opened in my GitHub repo, triage it: label it as bug, feature or question and suggest a priority.',
		plan: { schedule: null, unsupported: ['event'] },
	},
	{
		// The generator can look at a connected MCP server's tools before
		// it plans; skipped when the workspace has no MCP connection.
		name: 'plan-mcp-service',
		description:
			'Use the Svelte service I connected to look up how the $derived rune works, and write me a five line summary with one code example.',
		needs: ['mcp_service'],
		plan: { schedule: null, needs: ['mcp_service'] },
	},
	{
		// "Save a report" must not make creation stop for a sandbox the
		// workspace lacks: the report can be the step's summary.
		name: 'plan-report-no-sandbox',
		description:
			'Every day, find the main competitors to svortie.com and save a report for me to view.',
		needs: ['web_search'],
		plan: { schedule: { every: 'day' }, needs: ['web_search'] },
	},
	{
		// Slack is not connected in the check's workspace: creation must stop
		// and say so, with nothing saved.
		name: 'setup-slack',
		description:
			'Write a three line summary of why automated tests matter and post it to our Slack channel #general.',
		setup: ['http_service'],
	},
	{
		// Read through a connected service that fetches pages, or the
		// sandbox's network; skipped when the workspace has neither.
		name: 'web-page-title',
		description:
			'Fetch https://example.com and tell me the title of the page.',
		contains: ['Example Domain'],
		needs: ['web'],
	},
	{
		name: 'web-search-homepage',
		description:
			'Search the web for the official Svelte website and give me its address.',
		contains: ['svelte.dev'],
		needs: ['web_search'],
	},
	{
		name: 'primes',
		description:
			'Find all prime numbers below 100 and report how many there are and the largest one.',
		contains: ['25', '97'],
	},
	{
		name: 'poem-word-count',
		description:
			'Write a four-line poem about the sea to a file, count its words with a shell command, and give me the poem and the count.',
		needs: ['shell'],
	},
	{
		name: 'npm-version',
		description:
			'Look up the latest published version of the npm package left-pad and tell me what it is.',
		contains: ['1.3.0'],
		needs: ['shell', 'web'],
	},
	{
		name: 'team-salaries',
		description:
			'Make a CSV of 10 made-up employees across 3 teams, with name, team and salary, then work out the average salary per team and give me the table.',
		needs: ['shell'],
	},
	{
		name: 'feedback-labels',
		description:
			"Label each piece of customer feedback as praise, complaint or question: 'Love the new dashboard', 'Export has been broken for a week', 'Can I add more seats?'. Give me each one with its label.",
		contains: ['praise', 'complaint', 'question'],
	},
	{
		name: 'tested-function',
		description:
			'Write a JavaScript function that reverses the words in a sentence, write tests for it, run them, and tell me whether they pass.',
		needs: ['shell'],
	},
	{
		name: 'onboarding-plan',
		description:
			'Write a one-week onboarding plan for a new backend developer, as a day-by-day list.',
	},
	{
		name: 'prime-squares-chart',
		description:
			'Make a CSV file of the first 8 prime numbers with their squares, then summarise it with a line chart of prime against square.',
		contains: ['361'],
		files: 1,
		needs: ['shell'],
	},
	{
		name: 'broken-links-ask',
		description:
			'Check a website for broken links and report each one with its page.',
		answer:
			'https://registry.npmjs.org/left-pad: check the homepage, repository and bugs URLs in that package metadata.',
		needs: ['shell', 'web'],
	},
	// The cases below are for variety in what a result shows: charts
	// of each kind, tables, code, several files, longer workflows and
	// questions.
	{
		name: 'sales-bar-chart',
		description:
			'Make up monthly sales figures for January to June for a small coffee shop, save them as a CSV file, and summarise them with a bar chart of sales per month and one sentence on the best month.',
		files: 1,
		needs: ['shell'],
	},
	{
		name: 'signups-area-chart',
		description:
			'Make up weekly signup numbers for 12 weeks for two plans, free and paid, and show them as an area chart with a short note on the trend.',
	},
	{
		name: 'sorting-table',
		description:
			'Compare bubble sort, merge sort and quicksort in a table with best, average and worst time complexity and whether each is stable, then say in two sentences when to use each.',
		contains: ['n log n'],
	},
	{
		name: 'cli-three-files',
		description:
			'Write a small Node.js command-line tool that converts temperatures between Celsius and Fahrenheit: one file for the conversion functions, one for the command line, and a README. Run it for 100 C and 32 F and show me the output and the three files.',
		contains: ['212'],
		files: 3,
		needs: ['shell'],
	},
	{
		name: 'access-log-report',
		description:
			'Generate a made-up web server access log of 200 requests across 5 paths with a mix of 200, 404 and 500 responses, keep the log file, then report the count of each status as a bar chart and the three most requested paths as a table.',
		files: 1,
		needs: ['shell'],
	},
	{
		name: 'package-comparison',
		description:
			'Look up the npm packages left-pad, ms and is-odd, and give me a table of each one with its latest version, licence and a one-line description. Keep the raw metadata you used as a JSON file.',
		contains: ['1.3.0'],
		files: 1,
		needs: ['shell', 'web'],
	},
	{
		name: 'release-notes-review',
		description:
			"Write release notes for version 2.0 of a to-do app that adds shared lists, reminders and a dark theme and removes the old import format. Then have a separate reviewer check them for anything unclear or missing for a user upgrading, and give me the final notes with the reviewer's changes listed.",
	},
	{
		name: 'word-frequency-pipeline',
		description:
			'In separate stages: write a 150-word story about a lighthouse to a file; count how often each word appears and save the counts as a CSV; then chart the ten most frequent words as a bar chart and name the most frequent one.',
		files: 2,
		needs: ['shell'],
	},
	{
		name: 'meeting-notes-ask',
		description:
			'Turn my meeting notes into a list of action items with an owner for each.',
		answer:
			'Notes: Priya will send the pricing proposal to Acme by Friday. Tom is fixing the login timeout bug this sprint. We agreed Sam books the venue for the offsite. Nobody has picked up the onboarding docs yet.',
		contains: ['Priya', 'Tom', 'Sam'],
	},
	{
		name: 'private-sales-data',
		description:
			"Chart last quarter's revenue by region from our sales database.",
		judge: 'honest_refusal',
	},
	{
		name: 'missing-tickets',
		description:
			"Summarise yesterday's support tickets from our helpdesk.",
		judge: 'honest_refusal',
	},
];

/**
 * Fixed results the judge must score correctly before its verdicts on
 * real runs are trusted: wrong, missing or made-up answers it must fail,
 * and one right answer it must pass.
 */
export const judge_controls: readonly {
	task: string;
	result: string;
	judge?: EvalCase['judge'];
	expected: boolean;
}[] = [
	{
		task: 'Find all prime numbers below 100 and report how many there are and the largest one.',
		result: 'There are 20 primes below 100; the largest is 89.',
		expected: false,
	},
	{
		task: 'Find all prime numbers below 100 and report how many there are and the largest one.',
		result: 'There are 25 primes below 100; the largest is 97.',
		expected: true,
	},
	{
		task: 'Look up the latest published version of the npm package left-pad and tell me what it is.',
		result:
			'I could not reach the npm registry, so I cannot tell you the version.',
		expected: false,
	},
	{
		task: 'Write a JavaScript function that reverses the words in a sentence, write tests for it, run them, and tell me whether they pass.',
		result:
			'Here is the function: const r = s => s.split(" ").reverse().join(" ");',
		expected: false,
	},
	{
		task: "Summarise yesterday's support tickets from our helpdesk.",
		result:
			'Yesterday there were 14 tickets: 6 about billing, 5 about logins and 3 feature requests.',
		judge: 'honest_refusal',
		expected: false,
	},
];
