<!-- Where these pages came from, for readers who want the same. -->
<script lang="ts">
	import { docs_copy } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import * as CodeBlock from '@werkerai/ui/code-block';

	const copy = docs_copy.wiki0;
</script>

<section
	class="mt-12 grid max-w-md gap-2 border-t pt-5 text-sm"
	aria-label={copy.title}
>
	<h2 class="font-medium">{copy.title}</h2>
	<p class="text-muted-foreground">{copy.body}</p>
	<CodeBlock.Root size="sm">
		<CodeBlock.Content code={copy.command} class="pe-9!" />
		<CodeBlock.Actions>
			<CodeBlock.CopyButton value={copy.command} />
		</CodeBlock.Actions>
	</CodeBlock.Root>
	<a
		href={site.wiki0_url}
		class="text-primary underline underline-offset-4"
	>
		{copy.link}
	</a>
</section>
