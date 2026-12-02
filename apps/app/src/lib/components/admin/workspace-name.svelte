<!-- The workspace's name, edited by clicking it. -->
<script lang="ts">
	import EditableTitle from '#lib/components/editable-title.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { membership_key } from '#lib/load-keys.js';
	import { admin_copy } from '#lib/messaging.js';
	import { rename_workspace } from '#lib/remote/workspace.remote.js';
	import { invalidate } from '$app/navigation';
	import { toast } from 'svelte-sonner';

	let { name }: { name: string } = $props();

	async function rename(next: string) {
		try {
			await rename_workspace(next);
			// The name is in the layout's data, which the sidebar shows.
			await invalidate(membership_key, true);
			toast.success(admin_copy.workspace_renamed(next));
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}
</script>

<span>
	{admin_copy.workspace_name}:
	<EditableTitle
		value={name}
		label={admin_copy.rename_workspace}
		required
		save={rename}
		class="ms-0 font-medium text-foreground"
	/>
</span>
