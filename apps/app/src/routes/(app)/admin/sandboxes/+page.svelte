<script lang="ts">
	import PriceSettings from '#lib/components/admin/price-settings.svelte';
	import SandboxImagesCard from '#lib/components/admin/sandbox/images-card.svelte';
	import SandboxSettings from '#lib/components/admin/sandbox/settings.svelte';
	import { get_instance } from '#lib/remote/admin.remote.js';

	const instance = $derived(await get_instance());
</script>

<div class="grid gap-4">
	<SandboxSettings settings={instance} />
	<div class="max-w-5xl">
		<!-- A hosted provider cannot start a sandbox without its key. -->
		<SandboxImagesCard
			sandboxes_on={
				!!instance.sandbox_host &&
				(instance.sandbox_adapter === 'docker-gvisor' ||
					instance.sandbox_key_set)
			}
		/>
	</div>
	<PriceSettings />
</div>
