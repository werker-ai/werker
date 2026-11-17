/** Model-only scenarios: answer values are supplied only after a real pause. */
export type FactoryEvalPhase = {
	name: string;
	prompt: string;
	recipient: 'lead' | 'member';
	delegated: boolean;
	expected: string;
	answers: readonly { question: string; answer: string }[];
};

export type FactoryEvalCase = {
	name: string;
	phases: readonly FactoryEvalPhase[];
};

/** A fresh nonce prevents saved equipment or a guessed answer passing recall. */
export function factory_eval_cases(nonce: string): FactoryEvalCase[] {
	const project = `cedar-${nonce}`;
	const delivery = `heron-${nonce}`;
	const codename = `orchid-${nonce}`;

	return [
		{
			name: 'factory-delegation',
			phases: [
				{
					name: 'calculate',
					prompt:
						'Delegate to the specialist: calculate 17 multiplied by 23. The specialist must finish with only RESULT=<product>. After their result arrives, your final summary must repeat that exact result line. Do not calculate it yourself or ask the user anything.',
					recipient: 'lead',
					delegated: true,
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
						'Delegate this entire task to the specialist, including asking the user: obtain a project code and a delivery code. Neither value is known yet. The specialist must first call finish_step with needs_input and ask for the "project code" only. Once answered, it must pause again and ask for the "delivery code" only. Do not combine questions, guess values or repeat an answered question. After both answers, the specialist must finish with only RESULT=<project code>|<delivery code>, retaining both answers exactly. The lead must not ask these questions; after the specialist finishes, repeat its exact result line as your final summary.',
					recipient: 'lead',
					delegated: true,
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
					prompt: `Remember this project's codename for subsequent messages in this thread: ${codename}. Finish with only STORED. Do not repeat the codename in your reply.`,
					recipient: 'member',
					delegated: false,
					expected: 'STORED',
					answers: [],
				},
				{
					name: 'recall-through-delegation',
					prompt:
						'Delegate to the specialist: retrieve the project codename supplied earlier in this thread and finish with only RESULT=<codename>. Use the thread history, not a new question or a guess. After the specialist finishes, repeat its exact result line as your final summary.',
					recipient: 'lead',
					delegated: true,
					expected: `RESULT=${codename}`,
					answers: [],
				},
			],
		},
	];
}
