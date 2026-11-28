<script lang="ts">
	import {
		connection_copy,
		github_app_copy,
	} from '#lib/messaging.js';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import type { ConnectionSummary } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import { tick } from 'svelte';
	import * as v from 'valibot';

	/**
	 * The GitHub App's part of the connection dialog. Before there is an
	 * App, the steps and a button that posts Werker's manifest to GitHub,
	 * which registers the App; after, a link to the App's install screen,
	 * where its repositories are chosen. Neither holds a credential:
	 * GitHub hands the App's key to the server.
	 */
	let {
		connection,
	}: {
		/** The saved App connection; absent before one is created. */
		connection?: ConnectionSummary;
	} = $props();

	const slug = $derived(connection?.config.app?.slug);

	const started = v.object({
		action: v.string(),
		manifest: v.string(),
	});

	let start = $state<v.InferOutput<typeof started> | null>(null);
	let pending = $state(false);
	let problem = $state<string | null>(null);
	let github_form = $state<HTMLFormElement>();

	/** Gets the manifest from the server, then posts it to GitHub. */
	async function continue_to_github() {
		pending = true;
		problem = null;

		try {
			const response = await fetch('/admin/github-app/new', {
				method: 'POST',
			});

			const parsed = v.safeParse(
				started,
				response.ok ? await response.json() : null,
			);

			if (!parsed.success) throw new Error('No manifest');
			start = parsed.output;
			await tick();
			github_form?.submit();
		} catch {
			problem = connection_copy.operation_failed;
			pending = false;
		}
	}
</script>

<div class="grid gap-3 text-sm">
	{#if slug}
		<p class="text-muted-foreground">{github_app_copy.manage_hint}</p>
		<Button
			href={`https://github.com/apps/${slug}/installations/new`}
			rel="noreferrer"
		>
			{github_app_copy.manage}
			<ExternalLinkIcon class="size-4" aria-hidden="true" />
		</Button>
	{:else}
		{#if problem}
			<Alert.Root variant="destructive">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		<p class="text-muted-foreground">{github_app_copy.permissions}</p>
		<ol class="grid list-decimal gap-2 ps-5">
			{#each github_app_copy.steps as step (step)}
				<li>{step}</li>
			{/each}
		</ol>
		<!-- GitHub's manifest flow: a POST of the manifest to GitHub. -->
		<form
			method="post"
			action={start?.action}
			bind:this={github_form}
		>
			<input type="hidden" name="manifest" value={start?.manifest} />
		</form>
		<Button disabled={pending} onclick={continue_to_github}>
			{github_app_copy.continue}
			<ExternalLinkIcon class="size-4" aria-hidden="true" />
		</Button>
	{/if}
</div>
