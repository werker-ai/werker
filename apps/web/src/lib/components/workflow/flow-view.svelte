<script lang="ts">
	import {
		Background,
		Controls,
		SvelteFlow,
		type Edge,
		type Node,
		type NodeTypes,
	} from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import { mode } from 'mode-watcher';
	import AddNode from './add-node.svelte';
	import StartNode from './start-node.svelte';
	import StepNode from './step-node.svelte';

	type Props = {
		/** Read once: the parent recreates this view when the nodes change. */
		initial_nodes: Node[];
		edges: Edge[];
		onnodeclick: (node: Node) => void;
		onpaneclick: () => void;
		/** A card was dragged and let go. */
		ondrop: (node: Node) => void;
	};

	let {
		initial_nodes,
		edges,
		onnodeclick,
		onpaneclick,
		ondrop,
	}: Props = $props();

	const node_types: NodeTypes = {
		start: StartNode,
		step: StepNode,
		add: AddNode,
	};

	// Svelte Flow writes measurements back into its nodes, so it owns
	// them as raw state, bound both ways.
	// svelte-ignore state_referenced_locally
	let nodes = $state.raw(initial_nodes);
</script>

<SvelteFlow
	bind:nodes
	{edges}
	nodeTypes={node_types}
	colorMode={mode.current ?? 'light'}
	fitView
	fitViewOptions={{ padding: 0.1, maxZoom: 1 }}
	nodeOrigin={[0, 0.5]}
	minZoom={0.3}
	maxZoom={1.5}
	nodesDraggable
	nodesConnectable={false}
	elementsSelectable={false}
	preventScrolling={false}
	zoomOnScroll={false}
	panOnScroll
	proOptions={{ hideAttribution: true }}
	onnodeclick={({ node }) => onnodeclick(node)}
	{onpaneclick}
	onnodedragstop={({ targetNode }) => {
		if (targetNode) ondrop(targetNode);
	}}
>
	<Background gap={18} size={1} />
	<Controls showLock={false} />
</SvelteFlow>
