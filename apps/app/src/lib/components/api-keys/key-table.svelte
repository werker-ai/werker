<!-- A list of API keys, each with a way to revoke it; with `owner`, whose each one is. -->
<script lang="ts" generics="Key extends ApiKey">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { api_keys_copy } from '#lib/messaging.js';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import type { ApiKey } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import type { Snippet } from 'svelte';
	import { toast } from 'svelte-sonner';

	type Props = {
		keys: readonly Key[];
		label: string;
		/** Whose a key is, where the list has other people's. */
		owner?: (key: Key) => string;
		/** Whether the viewer may revoke a key; the server refuses too. */
		can_revoke?: (key: Key) => boolean;
		revoke: (key: Key) => Promise<void>;
		actions?: Snippet;
	};

	let {
		keys,
		label,
		owner,
		can_revoke = () => true,
		revoke,
		actions,
	}: Props = $props();

	const date = (value: string) =>
		new Date(value).toLocaleDateString(undefined, {
			dateStyle: 'medium',
		});

	const columns = $derived<Column<Key>[]>([
		{
			key: 'name',
			label: api_keys_copy.name,
			sort: (key) => key.name,
		},
		...(owner
			? [
					{
						key: 'owner',
						label: api_keys_copy.owner,
						text: owner,
						sort: owner,
						filter: owner,
						cell_class: 'max-w-24 truncate sm:max-w-none',
					},
				]
			: []),
		{ key: 'access', label: api_keys_copy.access },
		{
			key: 'last_used',
			label: api_keys_copy.last_used,
			sort: (key) =>
				key.last_used_at ? Date.parse(key.last_used_at) : 0,
			text: (key) =>
				key.last_used_at
					? date(key.last_used_at)
					: api_keys_copy.never_used,
			class: 'hidden sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
		{
			key: 'expires',
			label: api_keys_copy.expires,
			sort: (key) => Date.parse(key.expires_at),
			text: (key) =>
				Date.parse(key.expires_at) > Date.now()
					? date(key.expires_at)
					: api_keys_copy.expired,
			class: 'hidden sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	]);

	async function revoke_key(key: Key) {
		try {
			await revoke(key);
			toast.success(api_keys_copy.revoked(key.name));
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}

	const row_actions = (key: Key): RowAction[] =>
		can_revoke(key)
			? [
					{
						label: api_keys_copy.revoke,
						icon: TrashIcon,
						destructive: true,
						confirm: {
							title: api_keys_copy.revoke_title(key.name),
							description: api_keys_copy.revoke_description,
							action: api_keys_copy.revoke,
						},
						run: () => revoke_key(key),
					},
				]
			: [];
</script>

<DataTable
	rows={[...keys]}
	{columns}
	key={(key) => key.id}
	{label}
	noun={api_keys_copy.noun}
	{row_actions}
	{actions}
>
	{#snippet cell(key, column)}
		{#if column === 'name'}
			<div class="grid">
				<span class="truncate font-medium">{key.name}</span>
				<span class="font-mono text-xs text-muted-foreground">
					{key.key_start}…
				</span>
			</div>
		{:else if column === 'access'}
			<div class="flex flex-wrap gap-1">
				<Badge variant="outline">
					{key.can_write
						? api_keys_copy.read_write
						: api_keys_copy.read}
				</Badge>
				{#if key.can_answer}
					<Badge variant="secondary">{api_keys_copy.answers}</Badge>
				{/if}
			</div>
		{/if}
	{/snippet}
</DataTable>
