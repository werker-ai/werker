<script lang="ts">
	import type { DocHeading } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';

	let { headings }: { headings: readonly DocHeading[] } = $props();

	let active = $state('');

	/** Marks the heading nearest the top of the screen. */
	function follow_headings() {
		const observer = new IntersectionObserver(
			(entries) => {
				const top = entries
					.filter((entry) => entry.isIntersecting)
					.sort(
						(a, b) =>
							a.boundingClientRect.top - b.boundingClientRect.top,
					)
					.at(0);

				if (top) active = top.target.id;
			},
			{ rootMargin: '-64px 0px -70% 0px' },
		);

		for (const { id } of headings) {
			const element = document.getElementById(id);

			if (element) observer.observe(element);
		}

		return () => observer.disconnect();
	}
</script>

<nav
	aria-labelledby="on-this-page"
	class="hidden xl:block"
	{@attach follow_headings}
>
	<h2 id="on-this-page" class="font-medium">
		{docs_copy.on_this_page}
	</h2>
	<ul class="mt-3 border-s">
		{#each headings as heading (heading.id)}
			<li class={heading.depth > 2 ? 'ps-3' : ''}>
				<a
					href={`#${heading.id}`}
					aria-current={
						active === heading.id ? 'location' : undefined
					}
					class="-ms-px block border-s border-transparent py-1 ps-3 text-muted-foreground hover:text-foreground aria-[current=location]:border-primary aria-[current=location]:text-foreground"
				>
					{heading.text}
				</a>
			</li>
		{/each}
	</ul>
</nav>
