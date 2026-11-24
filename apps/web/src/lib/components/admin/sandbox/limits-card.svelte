<script lang="ts">
	import {
		draft_size,
		with_size,
		type SandboxDraft,
	} from '#lib/components/admin/sandbox/draft.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import { docker_cloud_sizes } from '@werkerai/domain';

	/** What each sandbox gets: its size or limits, and its image. */
	let { draft = $bindable() }: { draft: SandboxDraft } = $props();

	const adapter = $derived(draft.sandbox_adapter);

	/** The Docker cloud size the CPU and memory limits come to. */
	const size = $derived(draft_size(draft));

	const size_label = (one: (typeof docker_cloud_sizes)[number]) =>
		sandboxes_copy.size_label(
			one.name,
			one.cpus,
			one.memory_mb / 1024,
		);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{sandboxes_copy.each}</Card.Title>
		<Card.Description>
			{adapter === 'docker-cloud'
				? sandboxes_copy.each_description_docker
				: sandboxes_copy.each_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<Field.Group>
			{#if adapter === 'docker-cloud'}
				<Field.Field>
					<Field.Label for="sandbox-size">
						{sandboxes_copy.size}
					</Field.Label>
					<Select.Root
						type="single"
						value={size.name}
						onValueChange={(name) => (draft = with_size(draft, name))}
					>
						<Select.Trigger id="sandbox-size" class="w-72">
							{size_label(size)}
						</Select.Trigger>
						<Select.Content>
							{#each docker_cloud_sizes as one (one.name)}
								<Select.Item
									value={one.name}
									label={size_label(one)}
								/>
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
			{:else}
				<div class="grid gap-4 sm:grid-cols-3">
					<Field.Field>
						<Field.Label for="sandbox-cpus">
							{sandboxes_copy.cpus}
						</Field.Label>
						<Input
							id="sandbox-cpus"
							type="number"
							min="0.1"
							step="0.5"
							placeholder={sandboxes_copy.no_limit}
							bind:value={draft.sandbox_cpus}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="sandbox-memory">
							{sandboxes_copy.memory}
						</Field.Label>
						<Input
							id="sandbox-memory"
							type="number"
							min="64"
							step="64"
							placeholder={sandboxes_copy.no_limit}
							bind:value={draft.sandbox_memory_mb}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="sandbox-pids">
							{sandboxes_copy.processes}
						</Field.Label>
						<Input
							id="sandbox-pids"
							type="number"
							min="1"
							placeholder={sandboxes_copy.no_limit}
							bind:value={draft.sandbox_pids_limit}
						/>
					</Field.Field>
				</div>
			{/if}
			<ul
				class="list-disc space-y-1 pl-4 text-sm text-muted-foreground"
			>
				{#each sandboxes_copy.notes[adapter] as note (note)}
					<li>{note}</li>
				{/each}
			</ul>
			<Field.Field>
				<Field.Label for="sandbox-image">
					{sandboxes_copy.image}
				</Field.Label>
				<Input
					id="sandbox-image"
					class="font-mono"
					bind:value={draft.sandbox_image}
				/>
				<Field.Description>
					{sandboxes_copy.image_hint}
				</Field.Description>
			</Field.Field>
		</Field.Group>
	</Card.Content>
</Card.Root>
