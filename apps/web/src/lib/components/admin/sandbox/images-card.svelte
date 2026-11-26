<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import {
		add_sandbox_image,
		get_sandbox_images,
		probe_sandbox_image,
		remove_sandbox_image,
		set_default_sandbox_image,
	} from '#lib/sandbox-images.remote.js';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';
	import { image_state } from './image-state.js';

	type Props = {
		/** Whether a sandbox provider is set up: without one nothing is probed. */
		sandboxes_on: boolean;
	};

	let { sandboxes_on }: Props = $props();

	const images = $derived(await get_sandbox_images());

	let adding = $state('');
	let busy = $state<string | null>(null);
	let problem = $state<string | null>(null);

	/** Runs one change; `key` marks the row or form it belongs to. */
	async function change(key: string, work: () => Promise<void>) {
		busy = key;
		problem = null;

		try {
			await work();

			return true;
		} catch (failure) {
			problem = failure_message(failure);

			return false;
		} finally {
			busy = null;
		}
	}

	async function add() {
		const image = adding.trim();

		if (!image) return;

		if (await change('add', () => add_sandbox_image(image)))
			adding = '';
	}

	const waiting = $derived(
		sandboxes_on && images.some((image) => image.probing),
	);

	/**
	 * Re-reads the images every few seconds while it is attached: a
	 * worker probes within seconds, and the card shows what it found.
	 */
	function follow_probes() {
		const timer = setInterval(
			() => void get_sandbox_images().refresh(),
			4000,
		);

		return () => clearInterval(timer);
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{sandboxes_copy.images}</Card.Title>
		<Card.Description>
			{sandboxes_copy.images_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-4">
		{#if problem}
			<Alert.Root variant="destructive">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}

		{#if waiting}
			<span hidden {@attach follow_probes}></span>
		{/if}

		<ul class="grid gap-3">
			{#each images as image (image.image)}
				{@const state = image_state(image, sandboxes_on)}
				<li
					class="grid gap-2 rounded-md border p-3"
					data-image={image.image}
				>
					<div class="flex flex-wrap items-center gap-2">
						<span class="font-mono text-sm">{image.image}</span>
						{#if image.is_default}
							<Badge variant="secondary">
								{sandboxes_copy.image_default}
							</Badge>
						{/if}
						{#if state === 'probing'}
							<Badge variant="outline">
								<LoaderIcon class="animate-spin" />
								{sandboxes_copy.image_probing}
							</Badge>
						{:else if state === 'failed'}
							<Badge variant="destructive">
								{sandboxes_copy.image_failed}
							</Badge>
						{/if}
						<div class="ml-auto flex flex-wrap items-center gap-1">
							{#if !image.is_default}
								<Button
									variant="ghost"
									size="sm"
									disabled={busy !== null}
									onclick={() =>
										change(image.image, () =>
											set_default_sandbox_image(image.image),
										)}
								>
									{sandboxes_copy.image_make_default}
								</Button>
							{/if}
							<Button
								variant="ghost"
								size="sm"
								disabled={busy !== null ||
									!sandboxes_on ||
									state === 'probing'}
								onclick={() =>
									change(image.image, () =>
										probe_sandbox_image(image.image),
									)}
							>
								{sandboxes_copy.image_probe}
							</Button>
							{#if !image.is_default}
								<Button
									variant="ghost"
									size="sm"
									disabled={busy !== null}
									onclick={() =>
										change(image.image, () =>
											remove_sandbox_image(image.image),
										)}
								>
									{sandboxes_copy.image_remove}
								</Button>
							{/if}
						</div>
					</div>
					{#if image.contents}
						<p class="text-sm text-muted-foreground">
							{image.contents}
						</p>
					{/if}
					{#if state === 'failed'}
						<p class="text-sm text-destructive">
							{image.probe_error}
						</p>
					{:else if state === 'off'}
						<p class="text-sm text-muted-foreground">
							{sandboxes_copy.image_off}
						</p>
					{:else if state === 'probing' && !image.contents}
						<p class="text-sm text-muted-foreground">
							{sandboxes_copy.image_probing_hint}
						</p>
					{/if}
				</li>
			{/each}
		</ul>

		<form
			class="flex flex-wrap items-center gap-2"
			onsubmit={(event) => {
				event.preventDefault();
				void add();
			}}
		>
			<Input
				class="w-72 font-mono"
				aria-label={sandboxes_copy.image_add_label}
				placeholder={sandboxes_copy.image_placeholder}
				bind:value={adding}
			/>
			<Button
				type="submit"
				size="sm"
				disabled={busy !== null || !adding.trim()}
			>
				{sandboxes_copy.image_add}
			</Button>
		</form>
		<p class="text-sm text-muted-foreground">
			{sandboxes_copy.image_add_hint}
		</p>
	</Card.Content>
</Card.Root>
