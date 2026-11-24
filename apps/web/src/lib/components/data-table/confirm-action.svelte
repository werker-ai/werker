<script lang="ts">
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { table_copy } from '#lib/messaging.js';
	import type { RowAction } from './types.js';

	/** Asks before running an action that has `confirm`. */
	let { confirming = $bindable() }: { confirming?: RowAction } =
		$props();
</script>

<AlertDialog.Root
	bind:open={
		() => confirming !== undefined,
		(open) => {
			if (!open) confirming = undefined;
		}
	}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{confirming?.confirm?.title}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{confirming?.confirm?.description}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{table_copy.cancel}</AlertDialog.Cancel>
			<AlertDialog.Action
				onclick={() => {
					void confirming?.run?.();
					confirming = undefined;
				}}
			>
				{#snippet child({ props })}
					<!-- Without the action's own classes: they are the default
					     button's, and would undo the variant chosen here. -->
					{@const { class: _default_look, ...action } = props}
					<Button
						{...action}
						variant={confirming?.destructive
							? 'destructive'
							: 'default'}
					>
						{confirming?.confirm?.action}
					</Button>
				{/snippet}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
