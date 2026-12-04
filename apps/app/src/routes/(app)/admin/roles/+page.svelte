<script lang="ts">
	import RolesPanel from '#lib/components/admin/roles-panel.svelte';
	import { get_permission_matrix } from '#lib/remote/admin.remote.js';

	const permissions = $derived(await get_permission_matrix());
</script>

<RolesPanel
	resources={permissions.resources}
	roles={permissions.roles}
/>
