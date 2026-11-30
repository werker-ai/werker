/** The form on the landing page, and the page an email links to. */
export const waiting_list_copy = {
	title: 'Interested?',
	lead: 'Werker is not open to everyone yet. Tell us what you want it for and we will email you when there is news.',
	label: 'Email',
	placeholder: 'you@example.com',
	join: 'Join the waiting list',
	joining: 'Joining…',
	/** The header's button, where there is little room. */
	join_short: 'Join',
	interest: 'What do you want?',
	interests: {
		use: 'I want to use Werker',
		host: 'Host it for my company',
	},
	privacy:
		'We use your address only for this, and keep it with Resend, who send our email.',
	results: {
		joined:
			'Check your inbox and open the link we sent. Nothing there in a few minutes? Look in spam.',
		invalid: 'That does not look like an email address.',
		closed:
			'We cannot take sign-ups right now. Please try again later.',
		failed: 'That did not work. Please try again.',
	},
	email: {
		subject: 'Confirm your interest in Werker',
		heading: 'Confirm your email',
		paragraphs: [
			'You asked us to keep you posted about Werker. Confirm this address and we will email you when there is news.',
		],
		action: 'Confirm my email',
		footer:
			'The link works for 7 days. If you did not ask for this, ignore it and nothing happens.',
	},
	page: {
		title: 'Waiting list',
		lead: 'Confirm your email to join the waiting list.',
		no_link: 'Open this page from the link in your email.',
		confirm: 'Confirm my email',
		confirmed:
			'You are on the list. We will email you when there is news.',
		old_link:
			'This link does not work any more. Join again from the front page.',
		home: 'Back to the front page',
	},
} as const;
