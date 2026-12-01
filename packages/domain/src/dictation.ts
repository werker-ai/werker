/** A live speech-to-text model a workspace can dictate with. */
export type DictationModel = {
	/** `adapter/model`, for example `openai/gpt-live-transcribe`. */
	readonly id: string;
	readonly label: string;
	/** The connection's adapter, e.g. `openai`. */
	readonly adapter: string;
};

/**
 * What a browser needs for one dictation: a short-lived credential for
 * the provider's live transcription, never the connection's own key.
 * The browser sends the microphone's audio straight to the provider.
 */
export type DictationGrant = {
	/** Says how the browser connects; one per provider protocol. */
	readonly adapter: 'openai';
	/** Where the browser posts its WebRTC offer. */
	readonly url: string;
	readonly client_secret: string;
	/** When the credential stops starting sessions, ISO 8601. */
	readonly expires_at: string;
};

/** A worker's answer to a dictation request. */
export type DictationAnswer =
	| { readonly grant: DictationGrant }
	| { readonly error: string };
