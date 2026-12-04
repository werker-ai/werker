/** What the fake form held when it was submitted. */
export type Submitted = Record<string, FormDataEntryValue>;

const hidden = (name: string) => ({
	as: (type: string, value?: string) => ({ type, name, value }),
});

const list = (name: string) =>
	Array.from({ length: 8 }, (_, index) =>
		hidden(`${name}[${index}]`),
	);

/**
 * A stand-in for the `queue_run` remote form in component tests. Its
 * description follows what is typed, as the real form's does, and
 * submitting calls `submitted` with what the form holds.
 */
export function fake_queue_run(submitted: (data: Submitted) => void) {
	let description = $state('');
	let model_id = $state('');

	const fields = {
		description: {
			as: () => ({
				name: 'description',
				get value() {
					return description;
				},
			}),
			value: () => description,
			set: (value: string) => {
				description = value;
			},
		},
		model_id: {
			...hidden('model_id'),
			value: () => model_id,
			set: (value: string) => {
				model_id = value;
			},
		},
		time_zone: hidden('time_zone'),
		connection_ids: list('connection_ids'),
		agent_ids: list('agent_ids'),
		workflow_ids: list('workflow_ids'),
		project_id: hidden('project_id'),
		starter_id: hidden('starter_id'),
		kind: hidden('kind'),
		now: hidden('now'),
		schedule: hidden('schedule'),
		attachments: {
			as: () => ({
				type: 'file',
				multiple: true,
				name: 'attachments',
			}),
		},
		allIssues: () => [],
	};

	// What is spread on the <form>: only its listeners.
	const form = {
		oninput: (event: Event) => {
			if (event.target instanceof HTMLTextAreaElement)
				description = event.target.value;
		},
		onsubmit: (event: SubmitEvent) => {
			event.preventDefault();

			if (event.currentTarget instanceof HTMLFormElement)
				submitted(
					Object.fromEntries(new FormData(event.currentTarget)),
				);
		},
	};

	return Object.defineProperties(form, {
		fields: { value: fields },
		pending: { value: 0 },
	});
}
