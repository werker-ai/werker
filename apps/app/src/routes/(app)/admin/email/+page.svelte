<script lang="ts">
	import EmailSettings from '#lib/components/admin/email/settings.svelte';

	let { data } = $props();
</script>

<EmailSettings email={data.email} />
