<script lang="ts">
	import {
		Badge,
		type BadgeVariant,
	} from '#lib/components/ui/badge/index.js';
	import type { RunStatus } from '@werkerai/domain';

	let { status }: { status: RunStatus } = $props();

	const variants: Record<RunStatus, BadgeVariant> = {
		queued: 'outline',
		running: 'secondary',
		done: 'default',
		failed: 'destructive',
	};
</script>

<Badge variant={variants[status]}>{status}</Badge>
