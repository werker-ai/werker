<script lang="ts">
	import {
		directive_file_path,
		type DirectiveProps,
	} from '#lib/markdown/markdown.js';
	import FileBlock from './file-block.svelte';

	// `::file[report.csv]` or `::file(path="report.csv")`
	let props: DirectiveProps = $props();
</script>

<FileBlock path={directive_file_path(props)} />
