<script lang="ts">
	import {
		Badge,
		type BadgeVariant,
	} from '#lib/components/ui/badge/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import type { RunStatus } from '@werkerai/domain';

	let { status }: { status: RunStatus } = $props();

	const variants: Record<RunStatus, BadgeVariant> = {
		queued: 'outline',
		running: 'secondary',
		done: 'default',
		failed: 'destructive',
		needs_input: 'outline',
		cancelled: 'outline',
	};
</script>

<Badge
	variant={variants[status]}
	class={status === 'needs_input'
		? 'border-amber-500/60 text-amber-600 dark:text-amber-400'
		: ''}>{runs_copy.status_label[status]}</Badge
>
