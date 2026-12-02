<!-- What one span said: a tool call's input and output, a model call's response. Read when its details open (get_span_text), not with the trace. -->
<script lang="ts">
	import CodeView from '#lib/components/observability/trace/code-view.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { get_span_text } from '#lib/remote/observability.remote.js';
	import type { TimelineSpan } from '@werkerai/domain';

	let { run_id, span }: { run_id: string; span: TimelineSpan } =
		$props();

	const text = $derived(
		await get_span_text({ run_id, span_id: span.id }),
	);

	// A tool's input is its script or command, else its arguments as JSON
	// (packages/runtime/src/spans.ts input_summary).
	const input_language = $derived.by(() => {
		if (span.name === 'codemode') return 'javascript';

		if (span.name === 'shell') return 'bash';

		return /^\s*[{[]/.test(text?.input_text ?? '') ? 'json' : 'text';
	});

	const output_language = $derived(
		/^\s*[{[]/.test(text?.output_text ?? '') ? 'json' : 'text',
	);
</script>

{#if span.kind === 'tool'}
	{#if text?.input_text}
		<CodeView
			code={text.input_text}
			language={input_language}
			label={copy.input}
		/>
	{/if}

	{#if text?.output_text}
		<CodeView
			code={text.output_text}
			language={output_language}
			label={copy.output}
		/>
	{/if}
{:else if span.kind === 'model'}
	<section class="grid min-w-0 gap-2">
		<h3 class="text-sm font-medium">{copy.response}</h3>
		{#if text?.response_text}
			<CodeView
				code={text.response_text}
				language="markdown"
				label={copy.assistant_response}
			/>
			{#if text.response_text_truncated}
				<p class="text-xs text-muted-foreground">
					{copy.response_truncated}
				</p>
			{/if}
		{:else}
			<p class="text-sm text-muted-foreground">
				{span.interrupted
					? copy.no_response_interrupted
					: copy.no_visible_text}
			</p>
		{/if}
	</section>
{/if}
