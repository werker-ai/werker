<script lang="ts">
	import type { ListOption, ListQuery } from '@werkerai/domain';
	import DataTable from './data-table.svelte';
	import type { Column } from './types.js';

	type Job = { id: string; name: string; state: string };

	let {
		rows,
		remote,
		with_detail = false,
	}: {
		rows: Job[];
		/** Rows open to show their state. */
		with_detail?: boolean;
		remote?: {
			query: ListQuery;
			page: number;
			total: number;
			all: number;
			options: Readonly<Record<string, readonly ListOption[]>>;
			onquery: (query: ListQuery) => void;
		};
	} = $props();

	const columns: Column<Job>[] = [
		{
			key: 'name',
			label: 'Name',
			text: (job) => job.name,
			sort: (job) => job.name,
		},
		{
			key: 'state',
			label: 'State',
			text: (job) => job.state,
			filter: (job) => job.state,
			filter_text: (state) => state.toUpperCase(),
		},
	];
</script>

<DataTable
	{rows}
	{columns}
	key={(job) => job.id}
	label="Jobs"
	noun="jobs"
	{remote}
	row_label={(job) => job.name}
	detail={with_detail ? detail : undefined}
/>

{#snippet detail(job: Job)}
	<p>{job.name} is {job.state}</p>
{/snippet}
