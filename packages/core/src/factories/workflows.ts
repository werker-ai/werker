import {
	delete_factory_workflow as db_delete_factory_workflow,
	insert_factory_workflow as db_insert_factory_workflow,
	list_factory_workflows as db_list_factory_workflows,
	type Db,
} from '@werkerai/db';
import type {
	FactoryWorkflowAttachment,
	FactoryWorkflowAttachmentInput,
} from '@werkerai/domain';
import * as v from 'valibot';

/** The longest a named kind of work or a condition may be. */
export const factory_workflow_text_limit = 200;

const words = v.pipe(
	v.string(),
	v.trim(),
	v.maxLength(factory_workflow_text_limit),
);

export const factory_workflow_requirement = v.picklist([
	'available',
	'required',
]);

/**
 * The fields of an attachment, as the write path takes them. One
 * source: the operation and the app's remote command both build their
 * input from this, so the rule is checked in one place.
 */
const factory_workflow_fields = {
	workflow_id: v.pipe(v.string(), v.minLength(1)),
	requirement: factory_workflow_requirement,
	kind_of_work: v.optional(words),
	applies_when: v.optional(words),
};

/** The rule: a required attachment must name the kind of work. */
export function factory_workflow_names_kind<
	Input extends {
		requirement: 'available' | 'required';
		kind_of_work?: string;
	},
>(input: Input) {
	return (
		input.requirement !== 'required' ||
		(input.kind_of_work ?? '').trim() !== ''
	);
}

/** What the app sends to attach a workflow to a factory. */
export const factory_workflow_input = v.pipe(
	v.object(factory_workflow_fields),
	v.check(
		factory_workflow_names_kind,
		'A required workflow needs the kind of work it is for.',
	),
);

/**
 * Attaching a workflow to one factory: the attachment fields and the
 * factory it belongs to, checked by the same rules.
 */
export const factory_workflow_attach_input = v.pipe(
	v.object({
		factory_id: v.pipe(v.string(), v.minLength(1)),
		...factory_workflow_fields,
	}),
	v.check(
		factory_workflow_names_kind,
		'A required workflow needs the kind of work it is for.',
	),
);

/** A factory's workflow attachments, oldest first. */
export function list_factory_workflows(
	db: Db,
	workspace_id: string,
	factory_id: string,
): Promise<FactoryWorkflowAttachment[]> {
	return db_list_factory_workflows(db, workspace_id, factory_id);
}

/**
 * Attaches a workflow to a factory, or changes the terms it is already
 * attached on. Returns false when the workflow is not one of the
 * workspace's saved ones (or the factory is gone).
 */
export function attach_factory_workflow(
	db: Db,
	workspace_id: string,
	factory_id: string,
	input: FactoryWorkflowAttachmentInput,
) {
	return db_insert_factory_workflow(
		db,
		workspace_id,
		factory_id,
		input,
	);
}

/** Removes a factory's attachment of a workflow. */
export function detach_factory_workflow(
	db: Db,
	workspace_id: string,
	factory_id: string,
	attachment_id: string,
) {
	return db_delete_factory_workflow(
		db,
		workspace_id,
		factory_id,
		attachment_id,
	);
}
