<script lang="ts">
	import CreationQuestions from '#lib/components/creation/creation-questions.svelte';
	import CreationSetup from '#lib/components/creation/creation-setup.svelte';
	import RunActions from '#lib/components/run/run-actions.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { creation_view, saved_page } from '#lib/creation.js';
	import { creation_copy, product } from '#lib/messaging.js';
	import { line_enter } from '#lib/motion.js';
	import type { RunPermissions } from '#lib/run/actions.js';
	import { get_run } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import CheckIcon from '@lucide/svelte/icons/check';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import type {
		RunDetail,
		RunEvent,
		RunOutcome,
	} from '@werkerai/domain';

	let {
		run,
		permissions,
		can_admin = false,
		instance_admin = false,
	}: {
		/** A described run whose work is not saved yet. */
		run: RunDetail;
		permissions: RunPermissions;
		/** May see the tenant's connections, and so be offered one to add. */
		can_admin?: boolean;
		/** May change the instance's sandbox settings. */
		instance_admin?: boolean;
	} = $props();

	// How long the saved line shows before the run's own page opens.
	const saved_beat_ms = 1200;

	let events = $state<RunEvent[]>([]);
	let live = $state<RunOutcome | undefined>();
	const current = $derived<RunOutcome>(live ?? run);
	const view = $derived(creation_view(events, current.status));

	const questions = $derived(
		current.status === 'needs_input' ? (current.questions ?? []) : [],
	);

	// What the work needs that is not set up, while creation waits for it.
	const setup = $derived(
		current.status === 'needs_input' ? (current.setup ?? []) : [],
	);

	const answered = () => {
		events = [];
		live = undefined;
		void get_run(run.id).refresh();
		stream++;
	};

	// Bumped after an answer, to follow creation again from the start.
	let stream = $state(0);

	const edit_href = $derived(
		`/new?q=${encodeURIComponent(run.instructions)}`,
	);

	// Follows the run's event stream while the page is mounted, as the
	// run page does; the attachment reruns after an answer and closes
	// the stream on teardown.
	const follow_creation = (_node: HTMLElement) => {
		void stream;
		const id = run.id;
		const source = new EventSource(`/runs/${id}/events`);
		let leaving: ReturnType<typeof setTimeout> | undefined;

		source.addEventListener('run-event', (message) => {
			const event: RunEvent = JSON.parse(message.data);

			if (events.some((e) => e.id === event.id)) return;
			events.push(event);

			// The work is saved: its run has a page of its own from here.
			// A team has its factory's page instead.
			const next = saved_page(id, event);

			if (next && !leaving) {
				leaving = setTimeout(() => {
					source.close();
					void goto(next, { replaceState: true });
				}, saved_beat_ms);
			}
		});
		source.addEventListener('run-status', (message) => {
			live = JSON.parse(message.data);

			if (live?.status === 'failed' || live?.status === 'cancelled')
				source.close();
		});

		return () => {
			clearTimeout(leaving);
			source.close();
		};
	};
</script>

<svelte:head>
	<title>{creation_copy.title} | {product.name}</title>
</svelte:head>

{#snippet marker(state: 'done' | 'live' | 'look' | 'ask')}
	<span
		class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border bg-background text-muted-foreground"
	>
		{#if state === 'live'}
			<LoaderCircleIcon
				class="size-3 animate-spin motion-reduce:animate-none"
			/>
		{:else if state === 'look'}
			<PlugIcon class="size-3" />
		{:else if state === 'ask'}
			<MessageCircleQuestionMarkIcon class="size-3 text-warning" />
		{:else}
			<CheckIcon class="size-3 text-success" />
		{/if}
	</span>
{/snippet}

<div
	class="flex flex-1 flex-col items-center px-4 py-10 md:py-16"
	{@attach follow_creation}
>
	<div class="flex w-full max-w-3xl flex-col gap-8">
		<header class="flex flex-wrap items-start justify-between gap-4">
			<h1
				class="creation-heading text-2xl font-semibold tracking-tight"
			>
				{setup.length > 0
					? creation_copy.setup_heading
					: creation_copy.heading[view.stage]}
			</h1>
			{#if view.stage !== 'saved'}
				<RunActions
					run={{ ...run, status: current.status }}
					{permissions}
					onstopped={() => {
						live = {
							...current,
							status: 'cancelled',
							finished_at: new Date().toISOString(),
						};
					}}
				/>
			{/if}
		</header>

		<section class="grid gap-2" aria-labelledby="creation-request">
			<h2
				id="creation-request"
				class="text-xs font-medium text-muted-foreground"
			>
				{creation_copy.request}
			</h2>
			<p
				class="creation-request rounded-xl border bg-card px-4 py-3 text-sm whitespace-pre-wrap"
			>
				{run.instructions}
			</p>
		</section>

		<section
			class="creation-rest grid gap-3"
			aria-labelledby="creation-progress"
		>
			<h2
				id="creation-progress"
				class="text-xs font-medium text-muted-foreground"
			>
				{creation_copy.progress}
			</h2>
			<ol class="grid gap-3 text-sm" aria-live="polite">
				{#if !view.started}
					{#if view.stage === 'queued'}
						<li in:line_enter class="flex items-start gap-3">
							{@render marker('live')}
							<span>{creation_copy.waiting}</span>
						</li>
					{/if}
				{:else}
					<li in:line_enter class="flex items-start gap-3">
						{@render marker('done')}
						<span>{creation_copy.read}</span>
					</li>
				{/if}

				{#each view.lines as line (line.line)}
					<li in:line_enter class="flex items-start gap-3">
						{#if line.kind === 'looking'}
							{@render marker(line.live ? 'live' : 'look')}
							<div class="grid min-w-0 gap-0.5">
								{#each line.looked as connection, index (index)}
									<span>{creation_copy.looked(connection)}</span>
								{:else}
									<span>{creation_copy.looking}</span>
								{/each}
							</div>
						{:else if line.kind === 'asked' || line.kind === 'setup'}
							{@render marker('ask')}
							<div class="grid min-w-0 gap-0.5">
								<span>
									{line.kind === 'setup'
										? creation_copy.setup_stopped
										: creation_copy.asked}
								</span>
								<!-- While it waits, the fields below say what was asked. -->
								<span
									hidden={view.stage === 'asking'}
									class="text-xs whitespace-pre-wrap text-muted-foreground"
								>
									{line.text}
								</span>
							</div>
						{:else}
							{@render marker(line.live ? 'live' : 'done')}
							<p
								class={[
									'min-w-0 wrap-anywhere whitespace-pre-wrap',
									line.kind === 'thinking' && 'text-muted-foreground',
									line.kind === 'thinking' &&
										!line.live &&
										'line-clamp-3',
								]}
							>
								{#if line.text}
									{line.text}
								{:else}
									{creation_copy.thinking}
								{/if}
								{#if line.live}
									<span
										class="ms-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-foreground/60 motion-reduce:animate-none"
										aria-hidden="true"
									></span>
								{/if}
							</p>
						{/if}
					</li>
				{/each}

				{#if view.stage === 'queued' && view.started}
					<li
						in:line_enter
						class="flex items-start gap-3 text-muted-foreground"
					>
						{@render marker('live')}
						<span>{creation_copy.waiting}</span>
					</li>
				{:else if view.stage === 'working' && !view.lines.some((line) => line.live)}
					<li
						in:line_enter
						class="flex items-start gap-3 text-muted-foreground"
					>
						{@render marker('live')}
						<span>{creation_copy.working}</span>
					</li>
				{:else if view.stage === 'saved'}
					<li
						in:line_enter
						class="flex items-start gap-3 font-medium"
					>
						{@render marker('done')}
						<span>
							{view.factory
								? creation_copy.team_created(view.factory.name)
								: creation_copy.saved(view.saved_steps ?? 0)}
						</span>
					</li>
				{/if}
			</ol>
		</section>

		{#if view.stage === 'asking' && questions.length > 0 && current.resumes !== undefined}
			{#if permissions.run_workflow}
				<CreationQuestions
					run_id={run.id}
					{questions}
					resumes={current.resumes}
					onanswered={answered}
				/>
			{/if}
		{:else if view.stage === 'asking' && setup.length > 0 && current.resumes !== undefined}
			<CreationSetup
				run_id={run.id}
				{setup}
				resumes={current.resumes}
				{can_admin}
				{instance_admin}
				can_continue={permissions.run_workflow}
				onanswered={answered}
			/>
		{:else if view.stage === 'failed' || view.stage === 'stopped'}
			<Alert.Root
				variant={view.stage === 'failed' ? 'destructive' : 'default'}
			>
				{#if view.stage === 'failed'}
					<Alert.Title class="wrap-anywhere whitespace-pre-wrap">
						{view.refused ?? current.error ?? ''}
					</Alert.Title>
				{/if}
				<Alert.Description>
					{view.stage === 'failed'
						? creation_copy.failed_description
						: creation_copy.stopped_description}
				</Alert.Description>
			</Alert.Root>
			<div>
				<Button variant="outline" href={edit_href}>
					<PencilIcon />{creation_copy.edit}
				</Button>
			</div>
		{/if}
	</div>
</div>
