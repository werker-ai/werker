<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import type { RunStatus } from '@werkerai/domain';
	import { Badge, type BadgeVariant } from '@werkerai/ui/badge';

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
	class={
		status === 'needs_input' ? 'border-warning/60 text-warning' : ''
	}
>
	{runs_copy.status_label[status]}
</Badge>
