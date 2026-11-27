/** What a form holds when submitted, the pressed button's value included. */
const form_values = (
	form: HTMLFormElement,
	submitter: HTMLElement | null,
) => Object.fromEntries(new FormData(form, submitter));

/** What a fake remote form reports when it is submitted. */
type Submitted = (
	key: string,
	data: ReturnType<typeof form_values>,
) => void;

// As a remote form's field does: a hidden input or a submit button
// gets its type and value with its name.
const field = (name: string) => ({
	as: (type: string, value?: string) =>
		value === undefined ? { name } : { type, name, value },
});

/**
 * A stand-in for a remote form in component tests: its fields give
 * their names (and a hidden field its value), and submitting calls
 * `submitted` with the form's key and what the form holds, the
 * pressed button's name and value included.
 */
export function fake_form(submitted: Submitted) {
	return {
		for: (key: string) => ({
			fields: {
				run_id: field('run_id'),
				resumes: field('resumes'),
				answer: field('answer'),
				decision: field('decision'),
				answers: [0, 1, 2, 3, 4].map((index) =>
					field(`answers[${index}]`),
				),
				allIssues: () => [],
			},
			pending: 0,
			enhance: (
				callback: (options: {
					submit: () => Promise<void>;
				}) => Promise<void>,
			) => ({
				onsubmit: (event: SubmitEvent) => {
					event.preventDefault();
					const form = event.currentTarget;

					if (!(form instanceof HTMLFormElement)) return;
					void callback({
						submit: async () => {
							submitted(key, form_values(form, event.submitter));
						},
					});
				},
			}),
		}),
	};
}
