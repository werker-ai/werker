import type { CreationOutcome } from '@werkerai/domain';

export const lifecycle_copy = {
	archive: 'Archive',
	restore: 'Restore',
	delete: 'Delete',
	archived: 'Archived',
	empty: 'Nothing archived.',
	failed: 'The change could not be saved.',
	title: (action: string, name: string) => `${action} ${name}?`,
	archive_note: (kind: CreationOutcome) =>
		kind === 'factory'
			? 'This factory leaves the list. Its rooms, runs, costs and project stay. You can restore it.'
			: 'This item leaves the list and its schedule is turned off. Its runs, costs and project stay. You can restore it.',
	delete_note: (kind: CreationOutcome) =>
		kind === 'factory'
			? 'This permanently removes its team, rooms and messages. Runs, recorded costs and the project stay.'
			: 'This permanently removes the saved item and its schedule. Runs, recorded costs and the project stay.',
};
