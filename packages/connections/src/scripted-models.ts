import { createModels } from '@earendil-works/pi-ai';
import {
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxToolCall,
} from '@earendil-works/pi-ai/providers/faux';

/** One answer of a scripted model: what it says, then a tool it calls. */
export type ScriptedAnswer = {
	say?: string;
	call?: { name: string; args: Parameters<typeof fauxToolCall>[1] };
};

/**
 * A model collection that answers from a script instead of a provider,
 * for tests of code that runs a model: no key, no network, no cost.
 * Each model call takes the next answer. `provider` and `model_id`
 * name the one model it has.
 */
export function scripted_models(answers: readonly ScriptedAnswer[]) {
	const faux = fauxProvider();
	const models = createModels();

	models.setProvider(faux.provider);
	faux.setResponses(
		answers.map((answer) =>
			fauxAssistantMessage(
				[
					...(answer.say ? [fauxText(answer.say)] : []),
					...(answer.call
						? [fauxToolCall(answer.call.name, answer.call.args)]
						: []),
				],
				{ stopReason: answer.call ? 'toolUse' : 'stop' },
			),
		),
	);

	return {
		models,
		provider: faux.provider.id,
		model_id: faux.getModel().id,
		/** How many model calls were made. */
		calls: () => faux.state.callCount,
	};
}
