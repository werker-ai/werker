import { project_path } from '@werkerai/domain';

// Part of the saved, editable step task, not the agent's standing role.
// Only the opening paragraph in this form declares files; mentions in the
// method, earlier outputs, and the user's brief are not requirements.
const files_heading = 'Required files:';

export function planned_task(step: {
	method: string;
	complete_when: string;
	required_files?: readonly string[];
}) {
	const method = step.method.trim();
	const done = step.complete_when.trim();

	if (!method || !done)
		throw new Error(
			'Give each step a method and a completion condition.',
		);
	const files = [...new Set(step.required_files ?? [])];

	for (const path of files) {
		const inside = project_path(path);

		if (
			!inside ||
			path !== `/work/${inside}` ||
			/[\r\n\0]/.test(path)
		)
			throw new Error(
				`Required file must be a single path under /work: ${path}`,
			);
	}

	return [
		...(files.length ? [[files_heading, ...files].join('\n')] : []),
		method,
		`Done when: ${done}`,
	].join('\n\n');
}

export function required_files(task: string) {
	const [heading, ...files] = (
		task
			.trimStart()
			.split(/\r?\n\s*\n/)
			.at(0) ?? ''
	).split(/\r?\n/);

	return heading === files_heading ? files : [];
}

/** Keep the declared deliverables even if the worker omitted them from its report. */
export function completion_files(
	required: readonly string[],
	reported: readonly string[],
) {
	const listed = new Set(reported.map(project_path));

	return [
		...reported,
		...required.filter((file) => !listed.has(project_path(file))),
	];
}
