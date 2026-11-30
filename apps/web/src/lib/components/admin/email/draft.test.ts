import { expect, test } from 'vitest';
import {
	can_save,
	draft_from_saved,
	keeps_password,
	preset_of,
	use_preset,
} from './draft.ts';

const saved = {
	host: 'smtp.resend.com',
	port: 465,
	security: 'tls',
	username: 'resend',
	from_name: 'Werker',
	from_address: 'noreply@example.com',
} as const;

test('a new form starts with Resend and needs a key and a sender', () => {
	const draft = draft_from_saved(null);

	expect(preset_of(draft)).toBe('resend');
	expect(can_save(draft, null)).toBe(false);
	expect(
		can_save(
			{
				...draft,
				password: 'fixture',
				from_address: 'noreply@example.com',
			},
			null,
		),
	).toBe(true);
});

test('a saved password is kept only for its own server and username', () => {
	const draft = draft_from_saved(saved);

	expect(can_save(draft, saved)).toBe(true);
	expect(keeps_password({ ...draft, username: 'other' }, saved)).toBe(
		false,
	);

	const moved = use_preset(draft, 'brevo');

	expect(moved.from_address).toBe('noreply@example.com');
	expect(can_save({ ...moved, username: 'me' }, saved)).toBe(false);
});

test('another server presets nothing', () => {
	const draft = use_preset(draft_from_saved(saved), 'other');

	expect(draft).toMatchObject({ host: '', username: '' });
	expect(preset_of(draft)).toBe('other');
});
