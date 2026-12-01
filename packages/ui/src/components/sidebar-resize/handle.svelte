<!--
	The edge of a sidebar, to drag: put it last in `Sidebar.Root`. Arrow
	keys resize it too, and a double click goes back to its own width.
-->
<script lang="ts">
	import {
		sidebar_width_max,
		sidebar_width_min,
		type SidebarWidth,
	} from './width.svelte.js';

	type Props = { width: SidebarWidth; label: string };

	let { width, label }: Props = $props();

	const key_step = 16;

	let handle = $state<HTMLDivElement>();
	let drag: { x: number; width: number } | null = null;

	const current_width = () =>
		handle
			?.closest('[data-slot=sidebar-container]')
			?.getBoundingClientRect().width ?? 0;

	function on_pointer_down(event: PointerEvent) {
		if (event.button !== 0) return;
		handle?.setPointerCapture(event.pointerId);
		drag = { x: event.clientX, width: current_width() };
	}

	function on_pointer_move(event: PointerEvent) {
		if (!drag || event.clientX === drag.x) return;
		width.resizing = true;
		width.set(drag.width + event.clientX - drag.x);
	}

	function on_pointer_up() {
		if (!drag) return;
		drag = null;
		width.resizing = false;
		width.save();
	}

	// Without this the browser selects text, or drags a link, as well.
	const on_mouse_down = (event: MouseEvent) => event.preventDefault();

	function on_keydown(event: KeyboardEvent) {
		const step = { ArrowLeft: -key_step, ArrowRight: key_step }[
			event.key
		];

		if (!step) return;
		event.preventDefault();
		width.set(current_width() + step);
		width.save();
	}

	function on_double_click() {
		width.reset();
		width.save();
	}
</script>

<!-- A separator that can be focused and moved is a control. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={handle}
	role="separator"
	aria-orientation="vertical"
	aria-label={label}
	aria-valuemin={sidebar_width_min}
	aria-valuemax={sidebar_width_max}
	aria-valuenow={width.px ?? undefined}
	tabindex="0"
	class="absolute inset-y-0 -end-2 z-20 hidden w-4 cursor-col-resize touch-none outline-none group-data-[state=collapsed]:hidden after:absolute after:inset-y-0 after:start-1/2 after:w-0.5 hover:after:bg-sidebar-border focus-visible:after:bg-sidebar-ring md:block"
	onmousedown={on_mouse_down}
	onpointerdown={on_pointer_down}
	onpointermove={on_pointer_move}
	onpointerup={on_pointer_up}
	onpointercancel={on_pointer_up}
	onkeydown={on_keydown}
	ondblclick={on_double_click}
></div>
