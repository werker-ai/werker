<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type {
		DocEdge,
		DocGroup,
		DocLink,
	} from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { goto } from '$app/navigation';
	import * as Card from '@werkerai/ui/card';
	import {
		forceCollide,
		forceLink,
		forceManyBody,
		forceX,
		forceY,
		type SimulationLinkDatum,
		type SimulationNodeDatum,
	} from 'd3-force';
	import { Chart, Svg } from 'layerchart';
	import { ForceSimulation } from 'layerchart/force';
	import type { PointerEventHandler } from 'svelte/elements';
	import { prefersReducedMotion } from 'svelte/motion';

	type Node = DocLink &
		SimulationNodeDatum & { degree: number; group: string };

	type Link = SimulationLinkDatum<Node> & DocEdge;

	type Props = {
		groups: readonly DocGroup[];
		edges: readonly DocEdge[];
	};

	let { groups, edges }: Props = $props();

	const copy = docs_copy.graph;

	const docs = $derived(
		groups.flatMap(({ title, docs }) =>
			docs.map((doc) => ({ ...doc, group: title })),
		),
	);

	const colours = [
		'var(--chart-1)',
		'var(--chart-2)',
		'var(--chart-3)',
		'var(--chart-4)',
		'var(--chart-5)',
	];

	/** A group's colour, by its place in the sidebar. */
	const group_colour = (title: string) =>
		colours[
			groups.findIndex((group) => group.title === title) %
				colours.length
		];

	/** The room the graph may take, in pixels, its titles included. */
	const graph_size = { width: 1040, height: 760 };

	let width = $state(0);
	let height = $state(0);

	/** Zoomed out to fit a smaller box, such as on a phone. */
	const fit = $derived(
		Math.min(1, width / graph_size.width, height / graph_size.height),
	);

	/** Zoomed out further than this, titles are too small to read. */
	const least_readable = 0.6;

	const titled = (slug: string) =>
		fit >= least_readable || (active !== null && near(slug));

	/** Longer titles would run into each other; the card has them whole. */
	const longest_label = 26;

	const label = (title: string) =>
		title.length > longest_label
			? `${title.slice(0, longest_label - 1).trimEnd()}…`
			: title;

	// A pair that links both ways is one line.
	const pairs = $derived([
		...new Map(
			edges.map((edge) => [
				[edge.source, edge.target].sort().join(' '),
				edge,
			]),
		).values(),
	]);

	const neighbours = $derived(
		new Map(
			docs.map(({ slug }) => [
				slug,
				new Set(
					pairs.flatMap(({ source, target }) => {
						if (source === slug) return [target];

						return target === slug ? [source] : [];
					}),
				),
			]),
		),
	);

	// The simulation moves these objects, so they are copies.
	const data = $derived({
		nodes: docs.map((doc): Node => ({
			...doc,
			degree: neighbours.get(doc.slug)?.size ?? 0,
		})),
		links: pairs.map((edge): Link => ({ ...edge })),
	});

	const moved_nodes = $derived(
		new Map(data.nodes.map((node) => [node.slug, node])),
	);

	const radius = (node: Node) => 5 + Math.sqrt(node.degree) * 2;

	/** Room for a title beside and below a doc at the edge. */
	const margin = { x: 80, y: 40 };

	const between = (value: number, most: number) =>
		Math.min(most, Math.max(-most, value));

	/** Keeps every doc in the room the zoom is fitted to. */
	function keep_inside() {
		for (const node of data.nodes) {
			node.x = between(node.x ?? 0, graph_size.width / 2 - margin.x);
			node.y = between(node.y ?? 0, graph_size.height / 2 - margin.y);
		}
	}

	const forces = $derived({
		link: forceLink<Node, Link>(data.links)
			.id((node) => node.slug)
			.distance(150)
			.strength(0.15),
		charge: forceManyBody<Node>().strength(-800),
		collide: forceCollide<Node>().radius((node) => radius(node) + 30),
		x: forceX<Node>(0).strength(0.09),
		y: forceY<Node>(0).strength(0.1),
		inside: keep_inside,
	});

	/** The doc pointed at or focused; the rest fade behind it. */
	let active = $state<string | null>(null);

	const active_node = $derived(
		active ? moved_nodes.get(active) : undefined,
	);

	const near = (slug: string) =>
		!active || slug === active || neighbours.get(active)?.has(slug);

	// How far the pointer moves before a press is a drag, not a click.
	const drag_threshold = 3;

	// Raised while a doc is dragged, so the others make room.
	let alpha_target = $state(0);

	let drag: {
		node: Node;
		x: number;
		y: number;
		moved: boolean;
	} | null = null;

	let dragged = false;

	type CirclePointerEvent = Parameters<
		PointerEventHandler<SVGCircleElement>
	>[0];

	function on_pointer_down(event: CirclePointerEvent, slug: string) {
		const node = moved_nodes.get(slug);

		if (event.button !== 0 || !node) return;
		// The doc moves instead of the whole chart.
		event.stopPropagation();
		event.currentTarget.setPointerCapture(event.pointerId);
		dragged = false;
		drag = { node, x: event.clientX, y: event.clientY, moved: false };
	}

	function on_pointer_move(event: CirclePointerEvent) {
		if (!drag) return;

		const distance = Math.hypot(
			event.clientX - drag.x,
			event.clientY - drag.y,
		);

		if (!drag.moved && distance < drag_threshold) return;
		const matrix = event.currentTarget.getScreenCTM();

		if (!matrix) return;

		const point = new DOMPoint(
			event.clientX,
			event.clientY,
		).matrixTransform(matrix.inverse());

		drag.moved = true;
		alpha_target = 0.3;
		drag.node.fx = drag.node.x = point.x;
		drag.node.fy = drag.node.y = point.y;
	}

	function on_pointer_up() {
		if (!drag) return;
		dragged = drag.moved;
		drag.node.fx = null;
		drag.node.fy = null;
		drag = null;
		alpha_target = 0;
	}

	function on_click(event: MouseEvent, slug: string) {
		// A drag ends with a click, which opens nothing.
		if (dragged) {
			event.preventDefault();
			dragged = false;

			return;
		}

		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		void goto(doc_path(slug));
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{copy.counts(docs.length, edges.length)}</Card.Title>
		<Card.Description>{copy.help}</Card.Description>
	</Card.Header>
	<Card.Content>
		<div
			class="relative h-[min(40rem,70dvh)] overflow-hidden rounded-lg border bg-background"
			bind:clientWidth={width}
			bind:clientHeight={height}
			role="group"
			aria-label={copy.label}
		>
			{#if width > 0}
				<Chart
					data={data.nodes}
					transform={{
						mode: 'canvas',
						scrollMode: 'scale',
						initialScale: fit,
						// The zoom is from the corner; this keeps it centred.
						initialTranslate: {
							x: ((1 - fit) * width) / 2,
							y: ((1 - fit) * height) / 2,
						},
					}}
					padding={{ top: 0, bottom: 0, left: 0, right: 0 }}
				>
					<Svg center>
						<ForceSimulation
							{forces}
							{data}
							cloneNodes={false}
							alphaTarget={alpha_target}
							static={prefersReducedMotion.current}
						>
							{#snippet children({ nodes, linkPositions })}
								{#each linkPositions as position, index (index)}
									{const pair = $derived(pairs[index])}
									<line
										{...position}
										class={
											pair &&
											active &&
											(pair.source === active ||
												pair.target === active)
												? 'stroke-primary'
												: 'stroke-foreground/15'
										}
									/>
								{/each}
								{#each nodes as node (node.slug)}
									<a
										href={doc_path(node.slug)}
										draggable="false"
										aria-label={node.title}
										class={[
											'touch-none transition-opacity outline-none [&:focus-visible>circle]:stroke-ring [&:focus-visible>circle]:stroke-3',
											near(node.slug) ? '' : 'opacity-25',
										]}
										onpointerenter={() => (active = node.slug)}
										onpointerleave={() => (active = null)}
										onfocus={() => (active = node.slug)}
										onblur={() => (active = null)}
										onclick={(event) => on_click(event, node.slug)}
									>
										<!-- svelte-ignore a11y_no_static_element_interactions -->
										<circle
											cx={node.x}
											cy={node.y}
											r={radius(node)}
											fill={group_colour(node.group)}
											onpointerdown={(event) =>
												on_pointer_down(event, node.slug)
											}
											onpointermove={on_pointer_move}
											onpointerup={on_pointer_up}
											onpointercancel={on_pointer_up}
										/>
										{#if titled(node.slug)}
											<text
												x={node.x}
												y={(node.y ?? 0) + radius(node) + 12}
												text-anchor="middle"
												class="fill-foreground stroke-background stroke-4 text-[11px] select-none [paint-order:stroke]"
											>
												{label(node.title)}
											</text>
										{/if}
									</a>
								{/each}
							{/snippet}
						</ForceSimulation>
					</Svg>
				</Chart>
			{/if}
			{#if active_node}
				<div
					class="pointer-events-none absolute inset-s-3 top-3 max-w-xs rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground"
				>
					<p class="font-medium">{active_node.title}</p>
					<p class="text-xs break-all text-muted-foreground">
						{doc_path(active_node.slug)}
					</p>
					<p class="mt-1 text-xs text-muted-foreground">
						{active_node.group} · {copy.links(active_node.degree)}
					</p>
				</div>
			{/if}
		</div>
		<ul
			class="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground"
		>
			{#each groups as group (group.title)}
				<li class="flex items-center gap-1.5">
					<span
						class="size-2.5 rounded-full"
						style:background={group_colour(group.title)}
					></span>
					{group.title}
				</li>
			{/each}
		</ul>
	</Card.Content>
</Card.Root>
