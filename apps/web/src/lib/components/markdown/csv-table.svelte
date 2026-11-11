<script lang="ts">
	import * as Table from '#lib/components/ui/table/index.js';
	import { parse_csv } from '#lib/csv.js';
	import { markdown_copy } from '#lib/messaging.js';

	type Props = {
		text: string;
		delimiter?: string;
		/** Rows shown, after the header. */
		max_rows?: number;
	};

	let { text, delimiter = ',', max_rows = 200 }: Props = $props();

	// One more than shown, to know whether some were left out.
	const rows = $derived(
		parse_csv(text, { delimiter, max_rows: max_rows + 2 }),
	);

	const header = $derived(rows[0] ?? []);
	const body = $derived(rows.slice(1, max_rows + 1));
	const cut = $derived(rows.length > max_rows + 1);
</script>

{#if header.length}
	<div class="grid gap-1">
		<div class="max-h-112 overflow-auto rounded-lg border">
			<Table.Root>
				<Table.Header class="sticky top-0 bg-card">
					<Table.Row>
						{#each header as cell, index (index)}
							<Table.Head>{cell}</Table.Head>
						{/each}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each body as row, row_index (row_index)}
						<Table.Row>
							{#each header as _, cell_index (cell_index)}
								<Table.Cell class="tabular-nums"
									>{row[cell_index] ?? ''}</Table.Cell
								>
							{/each}
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
		{#if cut}
			<p class="text-xs text-muted-foreground">
				{markdown_copy.rows_cut(max_rows)}
			</p>
		{/if}
	</div>
{/if}
