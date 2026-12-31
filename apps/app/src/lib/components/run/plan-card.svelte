<script lang="ts">
	import { plan_copy, shaping_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import BoxIcon from '@lucide/svelte/icons/box';
	import CalendarClockIcon from '@lucide/svelte/icons/calendar-clock';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleSlashIcon from '@lucide/svelte/icons/circle-slash';
	import type { PlanReport } from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import * as Collapsible from '@werkerai/ui/collapsible';

	let {
		plan,
		saved,
	}: {
		/** What the generated plan asked of the platform, and how it stands. */
		plan: PlanReport;
		/** The workflow or agent the plan belongs to, for its Schedule card. */
		saved: { workflow_id: string } | { agent_id: string };
	} = $props();

	const href = $derived(
		'workflow_id' in saved
			? `/workflows/${saved.workflow_id}`
			: `/agents/${saved.agent_id}`,
	);
</script>

<Card.Root class="gap-3 py-4">
	<Card.Header class="px-4">
		<Card.Title class="text-sm">{plan_copy.title}</Card.Title>
	</Card.Header>
	<Card.Content class="grid gap-4 px-4 text-sm">
		{#if plan.schedule}
			<div class="flex items-start gap-2">
				<CalendarClockIcon
					class="mt-0.5 size-4 shrink-0 text-muted-foreground"
				/>
				<div class="grid gap-1">
					<p>{plan_copy.schedule(plan.schedule)}</p>
					<p class="text-xs text-muted-foreground">
						{plan.schedule.enabled
							? plan_copy.schedule_on
							: plan_copy.schedule_off}
						<a
							{href}
							class="font-medium underline-offset-4 hover:underline"
						>
							{plan_copy.schedule_link}
						</a>
					</p>
				</div>
			</div>
		{/if}

		{#if plan.needs.length > 0}
			<div class="grid gap-2">
				<h3 class="text-xs font-medium text-muted-foreground">
					{plan_copy.needs}
				</h3>
				<ul class="grid gap-2">
					{#each plan.needs as need, index (index)}
						<li class="flex items-start gap-2">
							{#if need.ready}
								<CircleCheckIcon
									class="mt-0.5 size-4 shrink-0 text-success"
								/>
							{:else}
								<CircleAlertIcon
									class="mt-0.5 size-4 shrink-0 text-warning"
								/>
							{/if}
							<div class="grid min-w-0 gap-0.5">
								<p class="wrap-anywhere">{plan_copy.need(need)}</p>
								{#if need.missing}
									<p class="text-xs text-muted-foreground">
										{plan_copy.missing[need.missing](need)}
									</p>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if plan.sandbox_image}
			<div class="flex items-start gap-2">
				<BoxIcon
					class="mt-0.5 size-4 shrink-0 text-muted-foreground"
				/>
				<div class="grid min-w-0 gap-0.5">
					<p>{plan_copy.sandbox_image}</p>
					<p class="font-mono text-xs wrap-anywhere">
						{plan.sandbox_image}
					</p>
				</div>
			</div>
		{/if}

		<!-- What was agreed in the brief the work was shaped with. -->
		{#each
			[
				{ title: shaping_copy.done, lines: plan.brief?.done ?? [] },
				{
					title: shaping_copy.assumed,
					lines: plan.brief?.assumed ?? [],
				},
			] as list (list.title)
		}
			{#if list.lines.length > 0}
				<Collapsible.Root class="group/list">
					<Collapsible.Trigger
						class="flex w-full items-center gap-1.5 rounded text-start text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<ChevronRightIcon
							class="size-3.5 shrink-0 transition-transform group-data-[state=open]/list:rotate-90 motion-reduce:transition-none"
						/>
						{list.title}
						<span class="tabular-nums">({list.lines.length})</span>
					</Collapsible.Trigger>
					<Collapsible.Content forceMount>
						{#snippet child({ props, open })}
							{#if open}
								<div {...props} transition:slide_open>
									<ul class="grid list-disc gap-1 ps-5 pt-2">
										{#each list.lines as line, index (index)}
											<li class="wrap-anywhere">{line}</li>
										{/each}
									</ul>
								</div>
							{/if}
						{/snippet}
					</Collapsible.Content>
				</Collapsible.Root>
			{/if}
		{/each}

		{#if plan.unsupported.length > 0}
			<div class="grid gap-2">
				<h3 class="text-xs font-medium text-muted-foreground">
					{plan_copy.unsupported}
				</h3>
				<ul class="grid gap-2">
					{#each plan.unsupported as part, index (index)}
						<li class="flex items-start gap-2">
							<CircleSlashIcon
								class="mt-0.5 size-4 shrink-0 text-muted-foreground"
							/>
							<div class="grid min-w-0 gap-0.5">
								<p>{plan_copy.part(part.part)}</p>
								<p
									class="text-xs wrap-anywhere text-muted-foreground"
								>
									{part.what}
								</p>
							</div>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</Card.Content>
</Card.Root>
