<!-- Admin's sections under Admin in the sidebar, with their counts. -->
<script lang="ts">
	import { admin_badges } from '#lib/components/shell/admin-badges.js';
	import { admin_nav_sections } from '#lib/components/shell/nav-items.js';
	import SectionNav from '#lib/components/shell/section-nav.svelte';
	import {
		get_connections,
		get_members,
		get_models,
	} from '#lib/remote/admin.remote.js';

	let { instance_admin }: { instance_admin: boolean } = $props();

	// Not awaited: the sections show at once, their counts when they come.
	// The section pages share these queries, so a change there shows here.
	const members = $derived(get_members());
	const connections = $derived(get_connections());
	const models = $derived(get_models());

	const badges = $derived(
		admin_badges({
			members: members.current,
			connections: connections.current,
			models: models.current,
		}),
	);
</script>

<SectionNav sections={admin_nav_sections(instance_admin)} {badges} />
