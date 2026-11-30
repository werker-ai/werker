import {
	email_preset_names,
	email_presets,
	type EmailPreset,
	type EmailSettings,
} from '@werkerai/domain';

/** The form: the port is typed, and the password is never read back. */
export type EmailDraft = Omit<EmailSettings, 'port'> & {
	port: string;
	password: string;
};

/** The choice that presets nothing. */
export const other_server = 'other';

const other_preset: Omit<EmailPreset, 'name'> = {
	host: '',
	port: 587,
	security: 'starttls',
	username: '',
};

/** The provider whose server the draft uses. */
export const preset_of = (draft: Pick<EmailDraft, 'host'>) =>
	email_preset_names.find(
		(name) => email_presets[name].host === draft.host.trim(),
	) ?? other_server;

/** The draft moved to a provider's server; the sender stays. */
export function use_preset(
	draft: EmailDraft,
	name: string,
): EmailDraft {
	const chosen = email_preset_names.find((preset) => preset === name);
	const preset = chosen ? email_presets[chosen] : other_preset;

	return {
		...draft,
		host: preset.host,
		port: String(preset.port),
		security: preset.security,
		username: preset.username,
		password: '',
	};
}

export function draft_from_saved(
	saved: EmailSettings | null,
): EmailDraft {
	const empty: EmailDraft = {
		host: '',
		port: '',
		security: 'tls',
		username: '',
		from_name: 'Werker',
		from_address: '',
		password: '',
	};

	return saved
		? { ...saved, port: String(saved.port), password: '' }
		: use_preset(empty, 'resend');
}

/** Whether the stored password is for this draft's server and username. */
export const keeps_password = (
	draft: EmailDraft,
	saved: EmailSettings | null,
) =>
	!!saved &&
	saved.host === draft.host.trim().toLowerCase() &&
	saved.username === draft.username.trim();

export const can_save = (
	draft: EmailDraft,
	saved: EmailSettings | null,
) =>
	!!draft.host.trim() &&
	!!draft.port.trim() &&
	!!draft.username.trim() &&
	!!draft.from_address.trim() &&
	(!!draft.password.trim() || keeps_password(draft, saved));
