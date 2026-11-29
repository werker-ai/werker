<!-- What a stopped run came to: answered, delegated, quiet, blocked or failed. -->
<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import type { RunOutcomeLabel } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';

	let { outcome }: { outcome: RunOutcomeLabel } = $props();
</script>

<Badge
	variant="outline"
	class={[
		outcome === 'failed' && 'border-destructive/60 text-destructive',
		outcome === 'blocked' && 'border-warning/60 text-warning',
		outcome === 'quiet' && 'text-muted-foreground',
	]}
	title={runs_copy.outcome_hint}
>
	{runs_copy.outcome_label[outcome]}
</Badge>
