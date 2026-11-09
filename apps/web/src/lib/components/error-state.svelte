<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { error_copy } from '#lib/messaging.js';
	import FileQuestionIcon from '@lucide/svelte/icons/file-question';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

	let {
		status,
		href,
		link_label,
	}: { status: number; href: string; link_label: string } = $props();

	// 404s (including refusals, which are 404 so they reveal nothing)
	// get their own wording; anything else is a general failure.
	const not_found = $derived(status === 404);
</script>

<Empty.Root>
	<Empty.Header>
		<Empty.Media variant="icon">
			{#if not_found}<FileQuestionIcon />{:else}<TriangleAlertIcon
				/>{/if}
		</Empty.Media>
		<p class="font-mono text-sm text-muted-foreground">{status}</p>
		<Empty.Title>
			<h1>
				{not_found
					? error_copy.not_found_title
					: error_copy.error_title}
			</h1>
		</Empty.Title>
		<Empty.Description>
			{not_found ? error_copy.not_found : error_copy.error}
		</Empty.Description>
	</Empty.Header>
	<Empty.Content>
		<div class="flex gap-2">
			<Button {href}>{link_label}</Button>
			{#if !not_found}
				<Button variant="outline" onclick={() => location.reload()}>
					{error_copy.retry}
				</Button>
			{/if}
		</div>
	</Empty.Content>
</Empty.Root>
