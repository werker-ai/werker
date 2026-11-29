<script lang="ts">
	import CreationBrief from '#lib/components/creation/creation-brief.svelte';
	import CreationLines from '#lib/components/creation/creation-lines.svelte';
	import CreationOffers from '#lib/components/creation/creation-offers.svelte';
	import CreationQuestions from '#lib/components/creation/creation-questions.svelte';
	import CreationRequest from '#lib/components/creation/creation-request.svelte';
	import CreationSetup from '#lib/components/creation/creation-setup.svelte';
	import { follow_progress } from '#lib/components/creation/follow-progress.js';
	import ShapingProgress from '#lib/components/creation/shaping-progress.svelte';
	import Hint from '#lib/components/hint.svelte';
	import RunActions from '#lib/components/run/run-actions.svelte';
	import { creation_view, saved_page } from '#lib/creation.js';
	import {
		creation_copy,
		product,
		shaping_copy,
	} from '#lib/messaging.js';
	import type { RunPermissions } from '#lib/run/actions.js';
	import {
		answer_creation,
		start_creation,
	} from '#lib/runs.remote.js';
	import { shaping_stage } from '#lib/shaping.js';
	import { goto, invalidate } from '$app/navigation';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ZapIcon from '@lucide/svelte/icons/zap';
	import type {
		RunDetail,
		RunEvent,
		RunOutcome,
		ShapingDecision,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	let {
		run,
		permissions,
		can_admin = false,
		instance_admin = false,
		embedded = false,
	}: {
		/** A described run whose work is not saved yet. */
		run: RunDetail;
		permissions: RunPermissions;
		/** May see the tenant's connections, and so be offered one to add. */
		can_admin?: boolean;
		/** May change the instance's sandbox settings. */
		instance_admin?: boolean;
		/** In a dialog (New factory): no page title or page spacing. */
		embedded?: boolean;
	} = $props();

	// How long the saved line shows before the run's own page opens.
	const saved_beat_ms = 1200;

	let events = $state<RunEvent[]>([]);
	let live = $state<RunOutcome | undefined>();
	const current = $derived<RunOutcome>(live ?? run);
	const view = $derived(creation_view(events, current.status));

	const waiting = $derived(current.status === 'needs_input');
	const shaping = $derived(current.shaping ?? null);

	const questions = $derived(
		waiting ? (current.questions ?? []) : [],
	);

	// What the work needs that is not set up, while creation waits for it.
	const setup = $derived(waiting ? (current.setup ?? []) : []);

	// The brief creation stopped with, until the person has decided.
	const brief = $derived(
		waiting &&
			!questions.length &&
			!setup.length &&
			!shaping?.decision
			? shaping?.brief
			: undefined,
	);

	// The person went back from the brief to change their answers.
	let changing = $state(false);

	const stage = $derived(
		shaping_stage(current.status, {
			questions: questions.length,
			shaping,
			saved: view.stage === 'saved',
		}),
	);

	const form_id = $derived(
		`shaping-${run.id}-${current.resumes ?? 0}`,
	);

	// The question card's own form field for how the person continued,
	// so "just do it now" beside the stages can submit that form.
	const start_field = $derived(
		answer_creation.for(`${run.id}-${current.resumes ?? 0}`).fields
			.decision,
	);

	// "Just do it now" pressed while creation was working: it is sent
	// as soon as creation stops for the person.
	let start_queued = $state(false);

	const can_start_now = $derived(
		run.shape === true &&
			permissions.run_workflow &&
			stage < 4 &&
			setup.length === 0 &&
			(view.stage === 'queued' ||
				view.stage === 'working' ||
				view.stage === 'asking'),
	);

	// Bumped after an answer, to follow creation again from the start.
	let stream = $state(0);

	// "Just do it now" was what submitted the card's form.
	let starting = false;

	// Creation is queued again: the card goes, and its stream starts over.
	const answered = (given?: ShapingDecision) => {
		const decision = starting ? 'start' : given;

		events = [];
		changing = false;
		start_queued = false;
		starting = false;

		live = {
			...current,
			status: 'queued',
			questions: null,
			setup: null,
			offers: null,
			shaping:
				decision && shaping ? { ...shaping, decision } : shaping,
		};
		void invalidate(`/runs/${run.id}`);
		stream++;
	};

	// Sends a queued "just do it now" once creation waits for the person.
	const start_when_waiting = async (outcome: RunOutcome) => {
		const stopped =
			outcome.status === 'needs_input' &&
			!outcome.setup?.length &&
			(!!outcome.questions?.length || !!outcome.shaping?.brief);

		if (!start_queued || !stopped || outcome.resumes === undefined)
			return;
		start_queued = false;

		const started = await start_creation({
			run_id: run.id,
			resumes: String(outcome.resumes),
		}).catch(() => false);

		if (started) answered('start');
	};

	const heading = $derived.by(() => {
		if (setup.length > 0) return creation_copy.setup_heading;

		if (current.offers?.length) return creation_copy.offers_title;

		if (questions.length > 0 || (brief && changing))
			return shaping_copy.questions_heading;

		return brief
			? shaping_copy.brief_heading
			: creation_copy.heading[view.stage];
	});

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
			const outcome: RunOutcome = JSON.parse(message.data);

			live = outcome;
			void start_when_waiting(outcome);

			if (
				outcome.status === 'failed' ||
				outcome.status === 'cancelled'
			)
				source.close();
		});

		return () => {
			clearTimeout(leaving);
			source.close();
		};
	};
</script>

<svelte:head>
	{#if !embedded}
		<title>{creation_copy.title} | {product.name}</title>
	{/if}
</svelte:head>

<div
	class={[
		'flex flex-1 flex-col items-center',
		!embedded && 'px-4 py-10 md:py-16',
	]}
	{@attach follow_creation}
	{@attach follow_progress}
>
	<div class="flex w-full max-w-3xl flex-col gap-8">
		<header class="flex flex-wrap items-start justify-between gap-4">
			<h1
				class="creation-heading text-2xl font-semibold tracking-tight"
			>
				{heading}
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

		<CreationRequest
			instructions={run.instructions}
			picks={run.picks}
		/>

		{#if run.shape}
			<ShapingProgress kind={shaping?.kind ?? null} {stage}>
				{#snippet action()}
					{#if can_start_now}
						{@const answering =
							questions.length > 0 || (!!brief && changing)}
						{@const submitting = answering || !!brief}
						<Hint text={shaping_copy.start_now_hint}>
							{#snippet child(props)}
								<Button
									{...props}
									{...answering
										? start_field.as('submit', 'start')
										: {}}
									type={submitting ? 'submit' : 'button'}
									form={submitting ? form_id : undefined}
									formnovalidate={answering}
									variant="outline"
									size="sm"
									aria-pressed={submitting ? undefined : start_queued}
									onclick={(event) => {
										props.onclick?.(event);
										if (submitting) starting = true;
										else start_queued = !start_queued;
									}}
								>
									<ZapIcon />{!submitting && start_queued
										? shaping_copy.start_queued
										: shaping_copy.start_now}
								</Button>
							{/snippet}
						</Hint>
					{/if}
				{/snippet}
			</ShapingProgress>
		{/if}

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
			<CreationLines {view} />
		</section>

		<!-- What needs the person; scrolled into view when it appears. -->
		<div
			class="contents"
			data-needs-you={view.stage === 'asking' || undefined}
		>
			{#if view.stage === 'asking' && questions.length > 0 && current.resumes !== undefined}
				{#if permissions.run_workflow}
					<CreationQuestions
						run_id={run.id}
						{questions}
						resumes={current.resumes}
						{form_id}
						onanswered={() => answered('answered')}
					/>
				{/if}
			{:else if view.stage === 'asking' && brief && current.resumes !== undefined}
				{#if changing && shaping?.answered && permissions.run_workflow}
					<CreationQuestions
						run_id={run.id}
						questions={shaping.answered.questions}
						answers={shaping.answered.answers}
						resumes={current.resumes}
						{form_id}
						oncancel={() => (changing = false)}
						onanswered={() => answered('changed')}
					/>
				{:else}
					<CreationBrief
						run_id={run.id}
						{brief}
						resumes={current.resumes}
						{form_id}
						can_approve={permissions.run_workflow}
						onchange={shaping?.answered && permissions.run_workflow
							? () => (changing = true)
							: undefined}
						{edit_href}
						onapproved={() => answered('approved')}
					/>
				{/if}
			{:else if view.stage === 'asking' && waiting && current.offers?.length && current.resumes !== undefined}
				<CreationOffers {run} {current} {permissions} {answered} />
			{:else if view.stage === 'asking' && setup.length > 0 && current.resumes !== undefined}
				<CreationSetup
					run_id={run.id}
					{setup}
					resumes={current.resumes}
					{can_admin}
					{instance_admin}
					can_continue={permissions.run_workflow}
					onanswered={() => answered()}
				/>
			{:else if view.stage === 'failed' || view.stage === 'stopped'}
				<Alert.Root
					variant={view.stage === 'failed'
						? 'destructive'
						: 'default'}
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
</div>
