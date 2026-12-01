/**
 * Which of a workspace's models runs may use: a model has to be available
 * (its provider's key can use it) and allowed by the workspace. The admin
 * page edits the allowed part as a draft of switch changes.
 */

import { admin_copy } from '#lib/messaging.js';
import type { WorkspaceModel } from '@werkerai/domain';

/** Switch changes not saved yet, by model ID. */
export type AllowanceDraft = Readonly<Record<string, boolean>>;

/** What saving a draft asks for: every model, or only the listed ones. */
export type AllowanceChange =
	| { readonly all: true }
	| { readonly all: false; readonly model_ids: string[] };

/** Not known to be unavailable: unchecked models count as available. */
export function available(model: WorkspaceModel): boolean {
	return model.available !== false;
}

/** Available and allowed, as saved. */
export function usable(model: WorkspaceModel): boolean {
	return available(model) && model.allowed;
}

/** Available and allowed, with the draft's change if it has one. */
export function is_allowed(
	model: WorkspaceModel,
	draft: AllowanceDraft,
): boolean {
	return available(model) && (draft[model.id] ?? model.allowed);
}

/** Whether the draft changes what some model is saved as. */
export function has_unsaved(
	models: readonly WorkspaceModel[],
	draft: AllowanceDraft,
): boolean {
	return models.some(
		(model) =>
			draft[model.id] !== undefined &&
			draft[model.id] !== model.allowed,
	);
}

/** A draft that switches every available model on or off. */
export function all_switched(
	models: readonly WorkspaceModel[],
	on: boolean,
): Record<string, boolean> {
	return Object.fromEntries(
		models.flatMap((model) =>
			available(model) ? [[model.id, on]] : [],
		),
	);
}

/**
 * What to save. Every available model on is saved as "allow all", so
 * models a provider adds later are allowed too.
 */
export function allowance_change(
	models: readonly WorkspaceModel[],
	draft: AllowanceDraft,
): AllowanceChange {
	const switchable = models.filter(available);
	const on = switchable.filter((model) => is_allowed(model, draft));

	return on.length === switchable.length
		? { all: true }
		: { all: false, model_ids: on.map((model) => model.id) };
}

export function availability(model: WorkspaceModel): string {
	if (model.available === null) return admin_copy.unchecked;

	return model.available
		? admin_copy.available
		: admin_copy.unavailable;
}

export function availability_variant(
	model: WorkspaceModel,
): 'outline' | 'secondary' | 'destructive' {
	if (model.available === null) return 'outline';

	return model.available ? 'secondary' : 'destructive';
}
