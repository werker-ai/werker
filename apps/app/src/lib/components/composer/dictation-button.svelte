<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { start_dictation } from '#lib/remote/dictation.remote.js';
	import {
		connect_openai_dictation,
		type LiveDictation,
	} from '#lib/dictation/openai-live.js';
	import {
		empty_transcript,
		heard,
		with_spoken,
	} from '#lib/dictation/transcript.js';
	import { failure_message } from '#lib/failure-message.js';
	import { new_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MicIcon from '@lucide/svelte/icons/mic';
	import SquareIcon from '@lucide/svelte/icons/square';
	import { Button } from '@werkerai/ui/button';
	import { onDestroy, onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	/** Dictation ends itself here; the provider bills by the minute. */
	const limit_ms = 5 * 60_000;

	let {
		text,
		onchange,
		listening = $bindable(false),
	}: {
		/** What the box holds now. */
		text: string;
		/** Called with the box's new text as words are heard. */
		onchange: (text: string) => void;
		/** True from the first click until dictation has ended. */
		listening?: boolean;
	} = $props();

	// The server cannot know whether the browser has a microphone API.
	let supported = $state(false);

	let phase = $state<'idle' | 'starting' | 'live' | 'stopping'>(
		'idle',
	);

	let stream: MediaStream | undefined;
	let live: LiveDictation | undefined;
	let limit: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		supported =
			!!navigator.mediaDevices?.getUserMedia &&
			'RTCPeerConnection' in window;
	});

	function release() {
		clearTimeout(limit);
		live?.close();
		live = undefined;

		for (const track of stream?.getTracks() ?? []) track.stop();
		stream = undefined;
		phase = 'idle';
		listening = false;
	}

	async function start() {
		phase = 'starting';
		listening = true;
		const before = text;
		let transcript = empty_transcript;

		try {
			// The microphone first: its permission prompt can outlast the
			// one-minute credential.
			stream = await navigator.mediaDevices.getUserMedia({
				audio: true,
			});
		} catch {
			release();
			toast.error(new_copy.dictate_no_microphone);

			return;
		}

		try {
			const grant = await start_dictation();

			live = await connect_openai_dictation(grant, stream, {
				on_event(event) {
					transcript = heard(transcript, event);
					onchange(with_spoken(before, transcript));
				},
				on_lost() {
					release();
					toast.error(new_copy.dictate_lost);
				},
			});
		} catch (cause) {
			release();
			// A remote function's refusal says why; a failed connection
			// to the provider gets Werker's own words.
			toast.error(
				cause instanceof Error
					? new_copy.dictate_failed
					: failure_message(cause),
			);

			return;
		}

		phase = 'live';
		limit = setTimeout(() => {
			toast.info(new_copy.dictate_limit);
			void stop();
		}, limit_ms);
	}

	async function stop() {
		if (phase !== 'live') return;
		phase = 'stopping';
		clearTimeout(limit);

		// No more audio; what was said is still being written.
		for (const track of stream?.getTracks() ?? []) track.stop();

		await live?.stop();
		release();
	}

	onDestroy(release);

	// What a screen reader is told as dictation moves along.
	const status = $derived(
		{
			idle: '',
			starting: new_copy.dictate_connecting,
			live: new_copy.dictate_listening,
			stopping: new_copy.dictate_finishing,
		}[phase],
	);

	// What the button does now, for its name and for screen readers.
	const label = $derived(
		{
			idle: new_copy.dictate,
			starting: new_copy.dictate_connecting,
			live: new_copy.dictate_stop,
			stopping: new_copy.dictate_finishing,
		}[phase],
	);
</script>

{#if supported}
	<Hint text={label}>
		{#snippet child(props)}
			<Button
				{...props}
				type="button"
				variant={phase === 'live' ? 'secondary' : 'ghost'}
				size="icon-sm"
				class={
					phase === 'live'
						? 'rounded-full text-destructive'
						: 'rounded-full text-muted-foreground'
				}
				disabled={phase === 'starting' || phase === 'stopping'}
				aria-pressed={phase === 'live'}
				aria-label={label}
				onclick={(event) => {
					props.onclick?.(event);
					if (phase === 'live') void stop();
					else void start();
				}}
			>
				{#if phase === 'live'}
					<SquareIcon
						class="fill-current motion-safe:animate-pulse"
					/>
				{:else if phase === 'starting' || phase === 'stopping'}
					<LoaderCircleIcon
						class="animate-spin motion-reduce:animate-none"
					/>
				{:else}
					<MicIcon />
				{/if}
			</Button>
		{/snippet}
	</Hint>
	{#if phase === 'starting' || phase === 'stopping'}
		<span
			class="text-xs text-muted-foreground"
			aria-hidden="true"
			transition:slide_open={{ axis: 'x' }}
		>
			{status}
		</span>
	{/if}
	<span class="sr-only" role="status">
		{status}
	</span>
{/if}
