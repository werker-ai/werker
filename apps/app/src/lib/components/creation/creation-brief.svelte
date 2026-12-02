<script lang="ts">
	import { shaping_copy } from '#lib/messaging.js';
	import { approve_brief } from '#lib/remote/runs.remote.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import type { CreationBrief } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	type Props = {
		run_id: string;
		/** What will be made, what done means and what was assumed. */
		brief: CreationBrief;
		resumes: number;
		/** The form's id, so "just do it now" can submit it from outside. */
		form_id: string;
		/** May approve it. */
		can_approve: boolean;
		/** Goes back to the answers the brief was written from, when it had any. */
		onchange?: (() => void) | undefined;
		/** Where the request can be edited, when there are no answers to change. */
		edit_href: string;
		/** Called once the brief is approved and creation is queued again. */
		onapproved: () => void;
	};

	let {
		run_id,
		brief,
		resumes,
		form_id,
		can_approve,
		onchange,
		edit_href,
		onapproved,
	}: Props = $props();

	const instance = $derived(
		approve_brief.for(`${run_id}-${resumes}`),
	);

	const fields = $derived(instance.fields);
	const heading = 'text-xs font-medium text-muted-foreground';
</script>

<Card.Root class="gap-4 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Description>
			{shaping_copy.will_make[brief.kind]}
		</Card.Description>
		<Card.Title class="text-base">{brief.name}</Card.Title>
		<p class="text-sm">{brief.summary}</p>
	</Card.Header>
	<Card.Content class="grid gap-5 px-5 text-sm">
		<section class="grid gap-2" aria-labelledby="brief-parts">
			<h3 id="brief-parts" class={heading}>
				{shaping_copy.parts[brief.kind]}
			</h3>
			<ol class="grid gap-1.5">
				{#each brief.parts as part, index (index)}
					<li class="flex items-start gap-2.5">
						<span
							class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs text-muted-foreground"
							aria-hidden="true"
						>
							{index + 1}
						</span>
						<span class="min-w-0 wrap-anywhere">{part}</span>
					</li>
				{/each}
			</ol>
		</section>
		<section class="grid gap-2" aria-labelledby="brief-done">
			<h3 id="brief-done" class={heading}>{shaping_copy.done}</h3>
			<ul class="grid gap-1.5">
				{#each brief.done as line, index (index)}
					<li class="flex items-start gap-2.5">
						<CheckIcon
							class="mt-0.5 size-4 shrink-0 text-success"
							aria-hidden="true"
						/>
						<span class="min-w-0 wrap-anywhere">{line}</span>
					</li>
				{/each}
			</ul>
		</section>
		<section class="grid gap-2" aria-labelledby="brief-assumed">
			<h3 id="brief-assumed" class={heading}>
				{shaping_copy.assumed}
			</h3>
			<ul class="grid list-disc gap-1.5 ps-5">
				{#each brief.assumed as line, index (index)}
					<li class="wrap-anywhere">{line}</li>
				{:else}
					<li class="-ms-5 list-none text-muted-foreground">
						{shaping_copy.nothing_assumed}
					</li>
				{/each}
			</ul>
		</section>
		<form
			id={form_id}
			{...instance.enhance(async ({ submit }) => {
				await submit();
				if (!fields.allIssues()?.length) onapproved();
			})}
			class="grid gap-3"
		>
			<input {...fields.run_id.as('hidden', run_id)} />
			<input {...fields.resumes.as('hidden', String(resumes))} />
			{#each fields.allIssues() ?? [] as issue, index (index)}
				<Alert.Root variant="destructive">
					<Alert.Description>{issue.message}</Alert.Description>
				</Alert.Root>
			{/each}
			<div class="flex flex-wrap items-center gap-2">
				{#if can_approve}
					<Button type="submit" disabled={instance.pending > 0}>
						{instance.pending > 0
							? shaping_copy.approving
							: shaping_copy.approve}
					</Button>
				{/if}
				{#if onchange}
					<Button type="button" variant="outline" onclick={onchange}>
						{shaping_copy.change_answers}
					</Button>
				{:else}
					<Button variant="outline" href={edit_href}>
						<PencilIcon />{shaping_copy.edit_request}
					</Button>
				{/if}
			</div>
			<p class="text-xs text-muted-foreground">
				{shaping_copy.brief_note}
			</p>
		</form>
	</Card.Content>
</Card.Root>
