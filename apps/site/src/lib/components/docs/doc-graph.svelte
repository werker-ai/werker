<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocEdge, DocLink } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { goto } from '$app/navigation';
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

	type Node = DocLink & SimulationNodeDatum & { degree: number };

	type Link = SimulationLinkDatum<Node> & DocEdge;

	type Props = {
		docs: readonly DocLink[];
		edges: readonly DocEdge[];
	};

	let { docs, edges }: Props = $props();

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

	const forces = $derived({
		link: forceLink<Node, Link>(data.links)
			.id((node) => node.slug)
			.distance(150)
			.strength(0.15),
		charge: forceManyBody<Node>().strength(-800),
		collide: forceCollide<Node>().radius((node) => radius(node) + 30),
		x: forceX<Node>(0).strength(0.09),
		y: forceY<Node>(0).strength(0.1),
	});

	/** The doc pointed at or focused; the rest fade behind it. */
	let active = $state<string | null>(null);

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

<div
	class="mt-6 h-[min(40rem,75dvh)] overflow-hidden rounded-lg border bg-card"
	role="group"
	aria-label={docs_copy.graph.label}
>
	<Chart
		data={data.nodes}
		transform={{ mode: 'canvas', scrollMode: 'scale' }}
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
						{@const pair = pairs[index]}
						<line
							{...position}
							class={pair &&
							active &&
							(pair.source === active || pair.target === active)
								? 'stroke-primary'
								: 'stroke-foreground/15'}
						/>
					{/each}
					{#each nodes as node (node.slug)}
						<a
							href={doc_path(node.slug)}
							draggable="false"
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
								class="fill-chart-1"
								onpointerdown={(event) =>
									on_pointer_down(event, node.slug)}
								onpointermove={on_pointer_move}
								onpointerup={on_pointer_up}
								onpointercancel={on_pointer_up}
							/>
							<text
								x={node.x}
								y={(node.y ?? 0) + radius(node) + 12}
								text-anchor="middle"
								class="fill-foreground stroke-card stroke-4 text-[11px] select-none [paint-order:stroke]"
							>
								{node.title}
							</text>
						</a>
					{/each}
				{/snippet}
			</ForceSimulation>
		</Svg>
	</Chart>
</div>
