<script lang="ts">
	import { history_copy as copy } from '#lib/messaging.js';
	import type { VersionChange, VersionValue } from '@werkerai/domain';

	/** What one version changed, field by field. */
	let { changes }: { changes: readonly VersionChange[] } = $props();

	const field_labels: Record<string, string> = copy.fields;
	const step_labels: Record<string, string> = copy.step_fields;

	const member_labels: Record<string, string> = copy.member_fields;

	const label = (change: VersionChange) =>
		(change.part?.kind === 'step'
			? step_labels[change.field]
			: undefined) ??
		(change.part?.kind === 'member'
			? member_labels[change.field]
			: undefined) ??
		field_labels[change.field] ??
		change.field;

	function shown(value: VersionValue) {
		if (value === null || value === '') return copy.values.none;

		if (value === true) return copy.values.yes;

		if (value === false) return copy.values.no;

		if (Array.isArray(value))
			return value.length ? value.join(', ') : copy.values.none;

		return String(value);
	}

	const line_marks = { same: ' ', added: '+', removed: '−' } as const;

	const line_classes = {
		same: 'text-muted-foreground',
		added: 'bg-success/15',
		removed:
			'bg-destructive/10 line-through decoration-destructive/40',
	} as const;

	const whole_labels = {
		added: copy.added,
		removed: copy.removed,
		changed: '',
	} as const;
</script>

<ul class="grid gap-3">
	{#each changes as change, index (index)}
		<li class="grid min-w-0 gap-1 text-sm">
			<p class="font-medium">
				{#if change.part}
					<span class="text-muted-foreground">
						{change.part.label} ·
					</span>
				{/if}
				{label(change)}
				{#if change.kind !== 'changed'}
					<span class="font-normal text-muted-foreground">
						· {whole_labels[change.kind]}
					</span>
				{/if}
			</p>
			{#if change.lines}
				<div
					class="max-h-64 overflow-auto rounded-md border font-mono text-xs"
				>
					{#each change.lines as line, at (at)}
						<div
							class="flex gap-2 px-2 py-0.5 {line_classes[line.kind]}"
							data-line={line.kind}
						>
							<span class="shrink-0 select-none" aria-hidden="true">
								{line_marks[line.kind]}
							</span>
							<span
								class="min-w-0 wrap-break-word whitespace-pre-wrap"
							>
								{line.text}
							</span>
						</div>
					{/each}
				</div>
			{:else if change.kind === 'changed'}
				<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
					<dt class="text-muted-foreground">{copy.before}</dt>
					<dd class="min-w-0 wrap-break-word whitespace-pre-wrap">
						{shown(change.before)}
					</dd>
					<dt class="text-muted-foreground">{copy.after}</dt>
					<dd class="min-w-0 wrap-break-word whitespace-pre-wrap">
						{shown(change.after)}
					</dd>
				</dl>
			{:else}
				<p
					class="line-clamp-4 text-xs wrap-break-word whitespace-pre-wrap text-muted-foreground"
				>
					{shown(
						change.kind === 'added' ? change.after : change.before,
					)}
				</p>
			{/if}
		</li>
	{/each}
</ul>
