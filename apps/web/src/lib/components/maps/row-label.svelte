<script lang="ts">
	let { data }: { data: { label: string } } = $props();
</script>

<p
	class="w-32 text-end text-xs font-medium tracking-wide text-muted-foreground uppercase"
>
	{data.label}
</p>
