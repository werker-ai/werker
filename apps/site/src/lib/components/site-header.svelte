<script lang="ts">
	import { first_doc_path } from '#lib/docs/links.ts';
	import {
		chrome_copy,
		docs_copy,
		page_label,
		waiting_list_copy,
	} from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '@werkerai/ui/button';
	import Logo from '@werkerai/ui/logo';

	const page_link = (slug: string) => ({
		href: resolve('/(site)/[slug]', { slug }),
		label: page_label(slug) ?? slug,
	});

	const links = [
		...chrome_copy.header.before.map(page_link),
		{ href: first_doc_path, label: docs_copy.title },
		...chrome_copy.header.after.map(page_link),
		{ href: resolve('/(site)/blog'), label: chrome_copy.blog },
	];

	const current = (href: string) =>
		page.url.pathname === href ||
		page.url.pathname.startsWith(`${href}/`);
</script>

<header class="border-b border-border">
	<div
		class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4 sm:px-10"
	>
		<a href={resolve('/(site)')} aria-label={chrome_copy.home}>
			<Logo wordmark class="font-display" />
		</a>
		<nav
			aria-label={chrome_copy.nav_label}
			class="order-last -mx-2 flex w-full gap-1 overflow-x-auto text-sm md:order-0 md:mx-0 md:w-auto md:flex-1"
		>
			{#each links as link (link.href)}
				<a
					href={link.href}
					aria-current={current(link.href) ? 'page' : undefined}
					class="rounded-md px-2 py-1.5 whitespace-nowrap text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:underline-offset-8"
				>
					{link.label}
				</a>
			{/each}
		</nav>
		<div class="ml-auto flex gap-2">
			<Button variant="outline" href={`${site.app_url}/sign-in`}>
				{chrome_copy.sign_in}
			</Button>
			<Button
				href={`${resolve('/(site)')}#waiting-list`}
				aria-label={waiting_list_copy.join}
			>
				{waiting_list_copy.join_short}
			</Button>
		</div>
	</div>
</header>
