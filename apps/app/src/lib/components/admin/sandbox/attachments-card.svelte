<script lang="ts">
	import type { SandboxDraft } from '#lib/components/admin/sandbox/draft.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import {
		attachment_count_limit,
		attachment_file_mb_limit,
	} from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';

	/** How many files a request may carry, and how large. */
	let { draft = $bindable() }: { draft: SandboxDraft } = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{sandboxes_copy.attachments}</Card.Title>
		<Card.Description>
			{sandboxes_copy.attachments_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field.Field>
				<Field.Label for="attachment-count">
					{sandboxes_copy.attachment_count}
				</Field.Label>
				<Input
					id="attachment-count"
					type="number"
					min="1"
					max={attachment_count_limit.max}
					bind:value={draft.attachment_count}
				/>
				<Field.Description>
					{sandboxes_copy.attachment_most(attachment_count_limit.max)}
				</Field.Description>
			</Field.Field>
			<Field.Field>
				<Field.Label for="attachment-file-mb">
					{sandboxes_copy.attachment_file_mb}
				</Field.Label>
				<Input
					id="attachment-file-mb"
					type="number"
					min="1"
					max={attachment_file_mb_limit.max}
					bind:value={draft.attachment_file_mb}
				/>
				<Field.Description>
					{sandboxes_copy.attachment_most(
						attachment_file_mb_limit.max,
					)}
				</Field.Description>
			</Field.Field>
		</div>
	</Card.Content>
</Card.Root>
