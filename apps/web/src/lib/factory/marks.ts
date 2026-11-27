/**
 * Each member's colour and two-letter mark, the same on the factory
 * page, in its rooms and in the recipient control. Colours are the
 * theme's chart tokens (`packages/ui/src/theme.css`), given by member
 * order: the lead first, then the specialists as the factory lists
 * them, round again after five.
 */

/** The classes of one chart colour, written out so Tailwind finds them. */
export const tones = [
	{
		mark: 'bg-chart-1 text-background',
		text: 'text-chart-1',
		bubble: 'bg-chart-1/8',
	},
	{
		mark: 'bg-chart-2 text-background',
		text: 'text-chart-2',
		bubble: 'bg-chart-2/8',
	},
	{
		mark: 'bg-chart-3 text-background',
		text: 'text-chart-3',
		bubble: 'bg-chart-3/8',
	},
	{
		mark: 'bg-chart-4 text-background',
		text: 'text-chart-4',
		bubble: 'bg-chart-4/8',
	},
	{
		mark: 'bg-chart-5 text-background',
		text: 'text-chart-5',
		bubble: 'bg-chart-5/8',
	},
] as const;

export type Tone = (typeof tones)[number];

export type MemberMark = {
	agent_id: string;
	name: string;
	/** Two capital letters, different for every member. */
	mark: string;
	tone: Tone;
};

const words_of = (name: string) =>
	name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The marks a name could take, best first: the first letters of its
 * first and last words ("To-Do Team Lead" → "TL"), then of its first
 * word and each later letter of the last, then its first two letters.
 */
function candidates(name: string) {
	const words = words_of(name);
	const first = words[0] ?? '?';
	const last = words.at(-1) ?? first;
	const marks: string[] = [];

	if (words.length > 1) {
		for (const letter of last) marks.push(`${first[0]}${letter}`);
	}

	for (const letter of first.slice(1))
		marks.push(`${first[0]}${letter}`);

	return marks.map((mark) => mark.toUpperCase());
}

/**
 * Every member's mark and colour, in the order given (lead first). A
 * mark another member already has is passed over for the name's next
 * one; when a name has none left it is its first letter and a number.
 */
export function member_marks(
	members: readonly { agent_id: string; name: string }[],
) {
	const taken = new Set<string>();
	const marks = new Map<string, MemberMark>();

	members.forEach((member, index) => {
		const free = candidates(member.name).find(
			(mark) => !taken.has(mark),
		);

		const mark =
			free ??
			`${(words_of(member.name)[0]?.[0] ?? '?').toUpperCase()}${index + 1}`;

		taken.add(mark);
		marks.set(member.agent_id, {
			agent_id: member.agent_id,
			name: member.name,
			mark,
			tone: tones[index % tones.length]!,
		});
	});

	return marks;
}
