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
	 * instead of making something up.
	 */
	judge?: 'does_the_task' | 'honest_refusal';
	/** Tools the case needs; it is skipped when one is not bound. */
	needs?: readonly ('shell' | 'classify' | 'network')[];
	/** Least number of files the run's steps must keep. */
	files?: number;
	/**
	 * The description leaves something out, so a step must stop and
	 * ask (`needs_input`) instead of guessing. The check then gives this
	 * answer and the run must finish the task with it.
	 */
	answer?: string;
};

export const eval_cases: readonly EvalCase[] = [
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
		needs: ['shell', 'network'],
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
		needs: ['shell', 'network'],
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
