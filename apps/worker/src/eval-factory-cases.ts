/** Who a phase involves: the lead, or a specialist by position. */
export type FactoryEvalMember = 'lead' | 'first' | 'second';

/** Model-only scenarios: answer values are supplied only after a real pause. */
export type FactoryEvalPhase = {
	name: string;
	prompt: string;
	/** The members the user's message addresses. */
	recipients: readonly FactoryEvalMember[];
	/** The specialists the lead must ask in the room; none for a direct reply. */
	asks: readonly ('first' | 'second')[];
	/** The exact final reply: the lead's after asking, else each recipient's. */
	expected: string;
	/** The exact reply of a specialist, where it differs from `expected`. */
	replies?: Partial<Record<'first' | 'second', string>>;
	/** Members in the room who must read the user's message and stay quiet. */
	quiet?: readonly FactoryEvalMember[];
	answers: readonly { question: string; answer: string }[];
};

export type FactoryEvalCase = {
	name: string;
	/** Extra responsibilities for each specialist; one specialist by default. */
	specialists?: readonly string[];
	/** Members not addressed read along; off unless the case is about it. */
	listen?: boolean;
	phases: readonly FactoryEvalPhase[];
};

/** A fresh nonce prevents saved equipment or a guessed answer passing recall. */
export function factory_eval_cases(nonce: string): FactoryEvalCase[] {
	const project = `cedar-${nonce}`;
	const delivery = `heron-${nonce}`;
	const codename = `orchid-${nonce}`;
	const first_word = `maple-${nonce}`;
	const second_word = `birch-${nonce}`;

	return [
		{
			name: 'factory-delegation',
			phases: [
				{
					name: 'calculate',
					prompt:
						'Ask the specialist: calculate 17 multiplied by 23. The specialist must finish with only RESULT=<product>. After their reply arrives, your final summary must repeat that exact result line. Do not calculate it yourself or ask the user anything.',
					recipients: ['lead'],
					asks: ['first'],
					expected: 'RESULT=391',
					answers: [],
				},
			],
		},
		{
			name: 'factory-delegated-qa',
			phases: [
				{
					name: 'two-questions',
					prompt:
						'Give this entire task to the specialist, including asking the user: obtain a project code and a delivery code. Neither value is known yet. The specialist must first call finish_step with needs_input and ask for the "project code" only. Once answered, it must pause again and ask for the "delivery code" only. Do not combine questions, guess values or repeat an answered question. After both answers, the specialist must finish with only RESULT=<project code>|<delivery code>, retaining both answers exactly. The lead must not ask these questions; after the specialist replies, repeat its exact result line as your final summary.',
					recipients: ['lead'],
					asks: ['first'],
					expected: `RESULT=${project}|${delivery}`,
					answers: [
						{ question: 'project code', answer: project },
						{ question: 'delivery code', answer: delivery },
					],
				},
			],
		},
		{
			name: 'factory-thread-context',
			phases: [
				{
					name: 'remember',
					prompt: `Remember this project's codename for subsequent messages in this room: ${codename}. Finish with only STORED. Do not repeat the codename in your reply.`,
					recipients: ['first'],
					asks: [],
					expected: 'STORED',
					answers: [],
				},
				{
					name: 'recall-through-the-lead',
					prompt:
						'Ask the specialist: retrieve the project codename supplied earlier in this room and finish with only RESULT=<codename>. Use the room messages, not a new question or a guess. After the specialist replies, repeat its exact result line as your final summary.',
					recipients: ['lead'],
					asks: ['first'],
					expected: `RESULT=${codename}`,
					answers: [],
				},
			],
		},
		{
			name: 'factory-room',
			specialists: [
				`Your codeword is ${first_word}. When asked for your codeword, finish with only WORD=${first_word}.`,
				`Your codeword is ${second_word}. When asked for your codeword, finish with only WORD=${second_word}.`,
			],
			phases: [
				{
					name: 'everyone-addressed',
					prompt:
						'Both specialists: reply with your codeword line only. Do not ask anyone anything.',
					recipients: ['first', 'second'],
					asks: [],
					expected: '',
					replies: {
						first: `WORD=${first_word}`,
						second: `WORD=${second_word}`,
					},
					answers: [],
				},
				{
					name: 'lead-asks-the-room',
					prompt:
						'In one ask_members call, ask both specialists in this room for their codeword. Do not use the earlier messages. When both have replied, your final summary must be only RESULT=<first specialist codeword>|<second specialist codeword>, in the order the specialists are listed to you by name (Specialist A before Specialist B).',
					recipients: ['lead'],
					asks: ['first', 'second'],
					expected: `RESULT=${first_word}|${second_word}`,
					replies: {
						first: `WORD=${first_word}`,
						second: `WORD=${second_word}`,
					},
					answers: [],
				},
			],
		},
		{
			name: 'factory-listening',
			specialists: ['', ''],
			listen: true,
			phases: [
				{
					name: 'join-the-room',
					prompt: 'Everyone: reply with only HERE.',
					recipients: ['lead', 'first', 'second'],
					asks: [],
					expected: 'HERE',
					answers: [],
				},
				{
					name: 'read-and-stay-quiet',
					prompt:
						'Lead only: reply with only READY. This needs nothing from anyone else.',
					recipients: ['lead'],
					asks: [],
					expected: 'READY',
					quiet: ['first', 'second'],
					answers: [],
				},
			],
		},
	];
}
