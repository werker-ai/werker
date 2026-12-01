<script lang="ts">
	import { pages } from '#lib/content.ts';
	import { first_doc_path } from '#lib/docs/links.ts';
	import {
		chrome_copy,
		docs_copy,
		page_label,
	} from '#lib/messaging.ts';
	import { resolve } from '$app/paths';

	const { footer } = chrome_copy;

	const machine_links = [
		{ href: resolve('/llms.txt'), label: footer.llms },
		{ href: resolve('/llms-full.txt'), label: footer.llms_full },
		{ href: resolve('/sitemap.xml'), label: footer.sitemap },
		{ href: resolve('/blog/rss.xml'), label: footer.feed },
	];
</script>

<footer class="mt-16 border-t border-border">
	<div
		class="mx-auto grid max-w-7xl gap-10 px-5 py-12 text-sm sm:px-10 md:grid-cols-12"
	>
		<div class="text-muted-foreground md:col-span-4">
			<p>{footer.note}</p>
			<p class="mt-2">{footer.licence}</p>
		</div>
		<nav aria-label={footer.pages_title} class="md:col-span-5">
			<h2 class="font-medium">{footer.pages_title}</h2>
			<ul class="mt-3 grid grid-cols-2 gap-2">
				{#each pages as entry (entry.slug)}
					<li>
						<a
							href={resolve('/(site)/[slug]', { slug: entry.slug })}
							class="text-muted-foreground hover:text-foreground"
						>
							{page_label(entry.slug) ?? entry.title}
						</a>
					</li>
				{/each}
				<li>
					<a
						href={first_doc_path}
						class="text-muted-foreground hover:text-foreground"
					>
						{docs_copy.title}
					</a>
				</li>
				<li>
					<a
						href={resolve('/(site)/blog')}
						class="text-muted-foreground hover:text-foreground"
					>
						{chrome_copy.blog}
					</a>
				</li>
			</ul>
		</nav>
		<nav aria-label={footer.machines_title} class="md:col-span-3">
			<h2 class="font-medium">{footer.machines_title}</h2>
			<ul class="mt-3 grid gap-2">
				{#each machine_links as link (link.href)}
					<li>
						<!-- Files, not pages: the browser loads them itself. -->
						<a
							href={link.href}
							data-sveltekit-reload
							class="text-muted-foreground hover:text-foreground"
						>
							{link.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	</div>
</footer>
