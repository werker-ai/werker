<script lang="ts">
	import SandboxAttachmentsCard from '#lib/components/admin/sandbox/attachments-card.svelte';
	import SandboxConcurrencyCard from '#lib/components/admin/sandbox/concurrency-card.svelte';
	import {
		draft_changed,
		draft_from_saved,
		save_payload,
	} from '#lib/components/admin/sandbox/draft.js';
	import SandboxLimitsCard from '#lib/components/admin/sandbox/limits-card.svelte';
	import SandboxNetworkCard from '#lib/components/admin/sandbox/network-card.svelte';
	import SandboxProviderCard from '#lib/components/admin/sandbox/provider-card.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import {
		get_instance,
		save_instance,
		save_sandbox_key,
	} from '#lib/remote/admin.remote.js';
	import type { InstanceSettingsView } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	type Props = {
		settings: InstanceSettingsView;
	};

	let { settings }: Props = $props();

	// Starts from the saved settings once; replaced only by discarding.
	// svelte-ignore state_referenced_locally
	let draft = $state(draft_from_saved(settings));
	let problem = $state<string | null>(null);
	let saving = $state(false);

	const dirty = $derived(draft_changed(draft, settings));

	/** Saves or removes the provider key; resolves to whether it worked. */
	async function save_key(value: string | null) {
		problem = null;

		try {
			await save_sandbox_key(value);

			return true;
		} catch (failure) {
			problem = failure_message(failure);

			return false;
		}
	}

	async function save() {
		saving = true;
		problem = null;

		try {
			await save_instance(save_payload(draft));
			draft = draft_from_saved(await get_instance());
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			saving = false;
		}
	}
</script>

<!-- Settings read better at a form's width than across the page. -->
<div class="grid max-w-5xl gap-4" data-submit-scope>
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="max-w-2xl text-sm text-muted-foreground">
			{sandboxes_copy.description}
		</p>
		{#if dirty}
			<div class="flex items-center gap-2">
				<span class="text-xs text-muted-foreground">
					{sandboxes_copy.unsaved}
				</span>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => {
						draft = draft_from_saved(settings);
						problem = null;
					}}
				>
					{sandboxes_copy.discard}
				</Button>
				<Button
					size="sm"
					disabled={saving}
					onclick={save}
					data-submit
				>
					{saving ? sandboxes_copy.saving : sandboxes_copy.save}
				</Button>
			</div>
		{/if}
	</div>

	{#if problem}
		<Alert.Root variant="destructive">
			<Alert.Description>{problem}</Alert.Description>
		</Alert.Root>
	{/if}

	<SandboxProviderCard {settings} bind:draft onsave_key={save_key} />

	<div class="grid gap-4 lg:grid-cols-2">
		<SandboxLimitsCard bind:draft />
		<SandboxConcurrencyCard {settings} bind:draft />
	</div>

	<SandboxNetworkCard bind:draft />

	<SandboxAttachmentsCard bind:draft />
</div>
