<script lang="ts">
	import { creation_motion } from '#lib/motion.js';
	import { onNavigate } from '$app/navigation';

	let { children } = $props();

	// From describing the work to following its creation the page is
	// one surface: the box you typed in becomes "You asked for", and the
	// heading moves to the top. Named parts are matched in layout.css.
	onNavigate((navigation) => creation_motion(navigation));
</script>

{@render children()}
