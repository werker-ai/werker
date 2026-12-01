/**
 * Requests someone might type into /new, each with the saved items in
 * workspace-a that would do it if run as they are (by name), labelled by
 * hand on 2026-11-29 before any classifier answer was seen. Empty for
 * none. Step agents that read an earlier step's file (word-counter,
 * chart-maker, release-notes-reviewer, pr-build-tester) do not do a
 * request on their own.
 */
/**
 * When the labels were written: only the saved items that existed then
 * are scored, as later runs save more (34 in workspace-a).
 */
export const saved_offers_labelled_at = '2026-11-29T19:19:00Z';

export const saved_offer_cases: readonly {
	request: string;
	fits: readonly string[];
}[] = [
	// Matches, worded differently from the saved text.
	{
		request:
			'Give me three facts about honeybees and then a haiku made from them.',
		fits: ['Honeybee Haiku'],
	},
	{
		request: 'Write me an autumn haiku, 5-7-5.',
		fits: ['haiku-writer'],
	},
	{
		request:
			'List all the primes under 100, how many there are and the biggest.',
		fits: ['number-checker'],
	},
	{
		request:
			'What is the newest published version of left-pad on npm?',
		fits: ['npm-checker'],
	},
	{
		request: "What's the HTML title of https://example.com?",
		fits: ['page-reader'],
	},
	{
		request: 'Make me a checklist for planning my week.',
		fits: ['planning-writer'],
	},
	{
		request:
			'Release notes for our to-do app 2.0: shared lists, reminders, dark theme, old import format removed.',
		fits: ['todo-app-2.0-release-notes', 'release-notes-writer'],
	},
	{
		request:
			'Table comparing bubble sort, merge sort and quicksort: time complexity and stability.',
		fits: ['sorting-analyst'],
	},
	{
		request:
			'How many vowels are in the word "factory"? Do not count y.',
		fits: ['vowel-counter'],
	},
	{
		request:
			'Write a 150-word lighthouse story, count the words, and chart the ten most common.',
		fits: ['lighthouse-story-word-chart'],
	},
	{
		request:
			'Check the open Renovate PRs on cv0: build and test the latest one.',
		fits: ['Renovate PR check'],
	},
	{
		request:
			'Write a short thank-you note to a friend for their support lately.',
		fits: ['thank-you-note-writer'],
	},
	{
		request:
			'Write a short welcome message for new customers of a bike repair shop.',
		fits: ['customer-welcome-writer'],
	},
	{
		request: 'Triage the new issues in spences10/cv0.',
		fits: ['GitHub issue triager'],
	},
	{
		request:
			'Pull the action items, owners and deadlines out of the Priya/Tom/Sam meeting notes into a table.',
		fits: ['action-item-extractor'],
	},
	// Near misses: same kind of work, different subject or scope.
	{ request: 'Write a haiku about the sea.', fits: [] },
	{
		request: 'Find every prime number below 1000 and sum them.',
		fits: [],
	},
	{
		request: 'What is the latest version of react on npm?',
		fits: [],
	},
	{
		request: "What's the HTML title of https://werker.dev?",
		fits: [],
	},
	{
		request: 'Write release notes for version 3.1 of our CLI.',
		fits: [],
	},
	{
		request: 'Compare heap sort and radix sort in a table.',
		fits: [],
	},
	{
		request:
			'Write a 300-word story about a forest and save it to a file.',
		fits: [],
	},
	{
		request: 'Three facts about wasps, please.',
		fits: [],
	},
	{
		request:
			'Write a thank-you email to a client for renewing their contract.',
		fits: [],
	},
	// Unrelated.
	{
		request: 'Summarise the last week of commits in spences10/cv0.',
		fits: [],
	},
	{
		request:
			'Convert this CSV of expenses into monthly totals by category.',
		fits: [],
	},
	{
		request: 'Draft a privacy policy for a small mobile game.',
		fits: [],
	},
	{
		request:
			'Every Monday, email me a summary of open support tickets.',
		fits: [],
	},
	{ request: 'Plan a three-day trip to Lisbon.', fits: [] },
	{
		request: 'Translate our onboarding guide into Spanish.',
		fits: [],
	},
];
