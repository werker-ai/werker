<script lang="ts">
	import {
		get_history,
		restore_version,
	} from '#lib/remote/history.remote.js';
	import { history_copy as copy } from '#lib/messaging.js';
	import type { VersionedType } from '@werkerai/domain';
	import { toast } from 'svelte-sonner';
	import VersionHistory from './version-history.svelte';

	/** One definition's history, read when this is shown. */
	let {
		type,
		id,
		can_restore,
	}: { type: VersionedType; id: string; can_restore: boolean } =
		$props();

	const entries = $derived(await get_history({ type, id }));

	async function restore(version: number) {
		await restore_version({ type, id, version });
		toast.success(copy.restored(version));
	}
</script>

<VersionHistory {entries} {can_restore} {restore} />
