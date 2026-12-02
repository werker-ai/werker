<!-- The New factory dialog on /factories: the `/new` composer preset to make a factory, with a saved team to start from; the run it queues is followed in the dialog (questions, brief, Just do it now) until the factory's page opens. -->
<script lang="ts">
	import Composer from '#lib/components/composer/composer.svelte';
	import CreationView from '#lib/components/creation/creation-view.svelte';
	import { team_page_copy as copy } from '#lib/messaging.js';
	import {
		no_picks,
		type Mentionable,
		type Picks,
	} from '#lib/mentions/new-picks.js';
	import {
		get_run_detail,
		queue_run,
	} from '#lib/remote/runs.remote.js';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { RunModel } from '@werkerai/domain';
	import * as Dialog from '@werkerai/ui/dialog';
	import * as Field from '@werkerai/ui/field';
	import * as Select from '@werkerai/ui/select';

	let {
		open = $bindable(false),
		starter_id = $bindable(''),
		models,
		capabilities = [],
		dictation = false,
		mentionable,
	}: {
		open?: boolean;
		/** The saved team picked to start from; blank for none. */
		starter_id?: string;
		models: readonly RunModel[];
		capabilities?: readonly string[];
		dictation?: boolean;
		mentionable: Mentionable;
	} = $props();

	const id = $props.id();

	/** Bumped on each opening, so the composer starts over. */
	let opened = $state(0);

	/** The creation run the composer queued, followed here. */
	let run_id = $state<string>();

	// The form opens the run's page on /new; while the dialog is open the
	// dialog follows it instead.
	beforeNavigate(({ to, cancel }) => {
		const queued = to?.url.pathname.match(
			/^\/new\/([0-9a-f-]{36})$/i,
		);

		if (!open || !queued) return;
		cancel();
		run_id = queued[1];
	});

	const starters = $derived(mentionable.starters);

	const starter = $derived(
		starters.find((each) => each.id === starter_id) ?? null,
	);

	const picked = $derived<Picks>({
		...no_picks,
		kind: 'factory',
		starter,
	});
</script>

<Dialog.Root
	bind:open={
		() => open,
		(next) => {
			if (next && !open) {
				opened++;
				run_id = undefined;
			}
			open = next;
		}
	}
>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>{copy.new_title}</Dialog.Title>
			<Dialog.Description>{copy.new_description}</Dialog.Description>
		</Dialog.Header>
		{#if run_id}
			<svelte:boundary>
				<CreationView
					run={await get_run_detail(run_id)}
					permissions={page.data.run_permissions}
					can_admin={page.data.can_admin}
					instance_admin={page.data.instance_admin}
					embedded
				/>
				{#snippet pending()}{/snippet}
			</svelte:boundary>
		{:else}
			<div class="grid min-w-0 gap-4">
				{#if starters.length > 0}
					<Field.Field>
						<Field.Label for="{id}-starter">
							{copy.start_from}
						</Field.Label>
						<Select.Root type="single" bind:value={starter_id}>
							<Select.Trigger id="{id}-starter" class="w-full">
								{starter?.name ?? copy.no_starter}
							</Select.Trigger>
							<Select.Content>
								<Select.Item value="" label={copy.no_starter} />
								{#each starters as each (each.id)}
									<Select.Item value={each.id} label={each.name} />
								{/each}
							</Select.Content>
						</Select.Root>
					</Field.Field>
				{/if}
				<!-- Another saved team starts the composer over from it. -->
				{#key `${opened}:${starter_id}`}
					<Composer
						form={queue_run}
						{models}
						{capabilities}
						{dictation}
						{mentionable}
						{picked}
					/>
				{/key}
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
