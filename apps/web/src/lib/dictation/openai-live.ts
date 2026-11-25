import type { DictationGrant } from '@werkerai/domain';
import {
	ends_item,
	read_transcription_event,
	type TranscriptionEvent,
} from './transcript.js';

/** How long connecting waits for the provider to be ready to hear. */
const ready_ms = 10_000;

/** How long stopping waits for the last words' final text. */
const final_text_ms = 4_000;

/** A microphone connected to live transcription. */
export type LiveDictation = {
	/** Asks for the final text, waits briefly for it, then disconnects. */
	stop(): Promise<void>;
	/** Disconnects now. */
	close(): void;
};

/** Resolves when the channel is open; rejects if that takes too long. */
function opened(channel: RTCDataChannel) {
	if (channel.readyState === 'open') return Promise.resolve();

	return new Promise<void>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error('Not connected in time')),
			ready_ms,
		);

		channel.addEventListener(
			'open',
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true },
		);
	});
}

/**
 * Connects the microphone to OpenAI's live transcription over WebRTC
 * with a short-lived credential: the audio goes straight from the
 * browser to OpenAI, and each transcription event comes back on a
 * data channel. Resolves once the provider is hearing the microphone.
 * `on_lost` is called if the connection fails after that.
 */
export async function connect_openai_dictation(
	grant: DictationGrant,
	stream: MediaStream,
	handlers: {
		on_event(event: TranscriptionEvent): void;
		on_lost(): void;
	},
): Promise<LiveDictation> {
	const peer = new RTCPeerConnection();
	const events = peer.createDataChannel('oai-events');
	let closed = false;
	let item_ended: (() => void) | undefined;

	const close = () => {
		closed = true;
		events.close();
		peer.close();
	};

	for (const track of stream.getAudioTracks()) {
		peer.addTrack(track, stream);
	}

	events.addEventListener('message', (message) => {
		const event = read_transcription_event(String(message.data));

		if (!event) return;

		handlers.on_event(event);

		if (ends_item(event)) item_ended?.();
	});

	peer.addEventListener('connectionstatechange', () => {
		if (closed || peer.connectionState !== 'failed') return;
		close();
		handlers.on_lost();
	});

	try {
		await peer.setLocalDescription(await peer.createOffer());

		const response = await fetch(grant.url, {
			method: 'POST',
			body: peer.localDescription?.sdp,
			headers: {
				authorization: `Bearer ${grant.client_secret}`,
				'content-type': 'application/sdp',
			},
		});

		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}

		await peer.setRemoteDescription({
			type: 'answer',
			sdp: await response.text(),
		});

		// The offer being accepted is not yet a connection: words said
		// before the channel opens would not be heard.
		await opened(events);
	} catch (cause) {
		close();
		throw cause;
	}

	return {
		close,
		async stop() {
			if (closed) return;

			if (events.readyState === 'open') {
				const ended = new Promise<void>((resolve) => {
					item_ended = resolve;
					setTimeout(resolve, final_text_ms);
				});

				// This model has no turn detection: committing the audio
				// heard so far is what produces its final text.
				events.send(
					JSON.stringify({ type: 'input_audio_buffer.commit' }),
				);
				await ended;
			}

			close();
		},
	};
}
