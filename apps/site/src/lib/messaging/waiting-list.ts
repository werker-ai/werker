import { link_days } from '#lib/waiting-list.ts';

/** The form on the landing page, and the dialog an email's link opens. */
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
		footer: `The link works for ${link_days} days. If you did not ask for this, ignore it and nothing happens.`,
	},
	dialog: {
		title: 'Confirm your email',
		lead: 'One click and you are on the waiting list.',
		confirm: 'Confirm my email',
		confirming: 'Confirming…',
		done_title: 'You are on the list',
		done: 'We will email you when there is news.',
		old_title: 'This link does not work any more',
		join_again: 'Join again',
		old: `Links work for ${link_days} days. Join again to get a new one.`,
	},
} as const;
