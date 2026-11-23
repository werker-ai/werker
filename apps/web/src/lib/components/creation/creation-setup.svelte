<script lang="ts">
	import SetupConnect from '#lib/components/creation/setup-connect.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import {
		creation_copy,
		plan_copy,
		runs_copy,
	} from '#lib/messaging.js';
	import { answer_run } from '#lib/runs.remote.js';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import type { NeedState } from '@werkerai/domain';

	type Props = {
		run_id: string;
		/** What the work needs that is not set up. */
		setup: readonly NeedState[];
		resumes: number;
		/** May see the tenant's connections, so can be offered one to add. */
		can_admin: boolean;
		/** May change the instance's sandbox settings. */
		instance_admin: boolean;
		/** May continue creation. */
		can_continue: boolean;
		/** Called once creation is queued again. */
		onanswered: () => void;
	};

	let {
		run_id,
		setup,
		resumes,
		can_admin,
		instance_admin,
		can_continue,
		onanswered,
	}: Props = $props();

	const instance = $derived(answer_run.for(`${run_id}-${resumes}`));
	const fields = $derived(instance.fields);

	const needs_sandbox = (need: NeedState) =>
		need.missing === 'sandbox' ||
		need.missing === 'network' ||
		need.missing === 'hosts';

	// A service can stand in for the sandbox only for pages and search.
	const connectable = (need: NeedState) =>
		need.ability === 'web' ||
		need.ability === 'web_search' ||
		need.missing === 'connection';
</script>

<Card.Root class="gap-4 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Title class="text-base">
			{creation_copy.setup_title}
		</Card.Title>
		<Card.Description>
			{creation_copy.setup_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-5 px-5">
		<ul class="grid gap-4 text-sm">
			{#each setup as need, index (index)}
				<li class="flex items-start gap-2">
					<CircleAlertIcon
						class="mt-0.5 size-4 shrink-0 text-warning"
						aria-hidden="true"
					/>
					<div class="grid min-w-0 gap-2">
						<div class="grid gap-0.5">
							<p class="font-medium wrap-anywhere">
								{plan_copy.need(need)}
							</p>
							{#if need.missing}
								<p class="text-xs text-muted-foreground">
									{plan_copy.missing[need.missing](need)}
								</p>
							{/if}
						</div>
						{#if connectable(need)}
							{#if can_admin}
								<SetupConnect {need} />
							{:else}
								<p class="text-xs text-muted-foreground">
									{creation_copy.ask_admin}
								</p>
							{/if}
						{/if}
						{#if needs_sandbox(need) && instance_admin}
							<a
								href="/admin?tab=sandboxes"
								class="text-sm font-medium underline-offset-4 hover:underline"
							>
								{need.ability === 'web'
									? creation_copy.or_sandbox
									: creation_copy.open_sandboxes}
							</a>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#if can_continue}
			<form
				{...instance.enhance(async ({ submit }) => {
					await submit();
					if (!fields.allIssues()?.length) onanswered();
				})}
				class="grid gap-3"
			>
				<input {...fields.run_id.as('hidden', run_id)} />
				<input {...fields.resumes.as('hidden', String(resumes))} />
				<input
					{...fields.answer.as('hidden', runs_copy.setup_answer)}
				/>
				{#each fields.allIssues() ?? [] as issue, index (index)}
					<Alert.Root variant="destructive">
						<Alert.Description>{issue.message}</Alert.Description>
					</Alert.Root>
				{/each}
				<div>
					<Button type="submit" disabled={instance.pending > 0}>
						{instance.pending > 0
							? creation_copy.continuing
							: creation_copy.setup_continue}
					</Button>
				</div>
			</form>
		{/if}
	</Card.Content>
</Card.Root>
