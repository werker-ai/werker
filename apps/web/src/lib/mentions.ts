/** A member's handle as typed after `@`: its name with spaces as hyphens. */
export const mention_handle = (name: string) =>
	name.trim().replace(/\s+/g, '-').toLowerCase();

/**
 * The members a message mentions by `@handle`, as agent IDs in the
 * team's order. `@all` and `@everyone` mention every member, and
 * `@lead` the lead whatever it is called.
 */
export function mentioned_members(
	text: string,
	members: readonly { id: string; name: string; role?: string }[],
): string[] {
	const typed = new Set(
		[...text.matchAll(/(?:^|[\s(])@([\p{L}\p{N}_-]+)/gu)].map(
			(match) => (match[1] ?? '').toLowerCase(),
		),
	);

	if (typed.has('all') || typed.has('everyone'))
		return members.map((member) => member.id);

	return members.flatMap((member) =>
		typed.has(mention_handle(member.name)) ||
		(member.role === 'lead' && typed.has('lead'))
			? [member.id]
			: [],
	);
}

/**
 * Recipients after the text changed: members newly mentioned are
 * added. A mention deleted again leaves its member addressed, so
 * editing the text never silently drops someone the user picked.
 */
export function with_new_mentions(
	recipients: readonly string[],
	before: readonly string[],
	now: readonly string[],
	members: readonly { id: string }[],
): string[] {
	const added = now.filter((id) => !before.includes(id));

	return added.length
		? members.flatMap((member) =>
				recipients.includes(member.id) || added.includes(member.id)
					? [member.id]
					: [],
			)
		: [...recipients];
}
