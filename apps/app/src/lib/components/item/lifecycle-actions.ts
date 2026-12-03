import type { RowAction } from '#lib/components/data-table/types.js';
import { failure_message } from '#lib/failure-message.js';
import { lifecycle_copy as copy } from '#lib/messaging.js';
import { delete_factory } from '#lib/remote/factories.remote.js';
import { change_saved } from '#lib/remote/saved-lifecycle.remote.js';
import { page } from '$app/state';
import ArchiveIcon from '@lucide/svelte/icons/archive';
import RestoreIcon from '@lucide/svelte/icons/archive-restore';
import TrashIcon from '@lucide/svelte/icons/trash-2';
import type { CreationOutcome } from '@werkerai/domain';
import { toast } from 'svelte-sonner';

export function lifecycle_actions(
	kind: CreationOutcome,
	item: { id: string; name: string },
	refresh: () => Promise<void>,
	archived = false,
): RowAction[] {
	const resource = kind === 'workflow' ? 'workflow' : 'agent';
	const actions: RowAction[] = [];

	const run =
		(action: 'archive' | 'delete' | 'restore') => async () => {
			try {
				if (kind === 'factory' && action === 'delete')
					await delete_factory(item.id);
				else await change_saved({ kind, id: item.id, action });
				await refresh();
			} catch (failure) {
				toast.error(failure_message(failure));
			}
		};

	function confirmed(action: 'archive' | 'delete'): RowAction {
		const label = copy[action];

		return {
			label,
			icon: action === 'archive' ? ArchiveIcon : TrashIcon,
			destructive: action === 'delete',
			confirm: {
				title: copy.title(label, item.name),
				description:
					action === 'archive'
						? copy.archive_note(kind)
						: copy.delete_note(kind),
				action: label,
			},
			run: run(action),
		};
	}

	if (page.data.edit_permissions[resource])
		actions.push(
			archived
				? {
						label: copy.restore,
						icon: RestoreIcon,
						run: run('restore'),
					}
				: confirmed('archive'),
		);

	if (page.data.delete_permissions[resource])
		actions.push(confirmed('delete'));

	return actions;
}
