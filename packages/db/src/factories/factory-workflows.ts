import type {
	FactoryWorkflowAttachment,
	FactoryWorkflowAttachmentInput,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';

const attachment_select = `SELECT a.id, a.factory_id, a.workflow_id,
       w.name AS workflow_name, a.requirement, a.kind_of_work,
       a.applies_when, a.created_at::text
 FROM factory_workflows a
 JOIN workflows w ON w.id = a.workflow_id AND w.workspace_id = a.workspace_id`;

/** A factory's workflow attachments, oldest first. */
export function list_factory_workflows(
	db: Db,
	workspace_id: string,
	factory_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<FactoryWorkflowAttachment>(
			`${attachment_select}
			 WHERE a.factory_id = $1 ORDER BY a.created_at, a.id`,
			[factory_id],
		);

		return rows;
	});
}

/**
 * Attaches one of the workspace's saved workflows to a factory. The
 * requirement is stored on the attachment: attaching the same workflow
 * to another factory is a separate row with its own terms. Returns
 * false when the workflow is not one of this workspace's saved ones.
 */
export function insert_factory_workflow(
	db: Db,
	workspace_id: string,
	factory_id: string,
	input: FactoryWorkflowAttachmentInput,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const required = input.requirement === 'required';

		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factory_workflows
			   (workspace_id, factory_id, workflow_id, requirement, kind_of_work, applies_when)
			 SELECT $1, f.id, w.id, $3, $4, $5
			 FROM factories f
			 JOIN workflows w ON w.id = $2 AND w.workspace_id = f.workspace_id
			 WHERE f.workspace_id = $1 AND f.id = $6 AND f.archived_at IS NULL
			   AND w.archived_at IS NULL
			 ON CONFLICT (workspace_id, factory_id, workflow_id) DO UPDATE
			   SET requirement = EXCLUDED.requirement,
			       kind_of_work = EXCLUDED.kind_of_work,
			       applies_when = EXCLUDED.applies_when
			 RETURNING id`,
			[
				workspace_id,
				input.workflow_id,
				input.requirement,
				required ? (input.kind_of_work ?? '').trim() : '',
				(input.applies_when ?? '').trim(),
				factory_id,
			],
		);

		return rows[0]?.id;
	});
}

/** Removes a factory's attachment of a workflow. */
export function delete_factory_workflow(
	db: Db,
	workspace_id: string,
	factory_id: string,
	attachment_id: string,
) {
	return db.with_workspace(workspace_id, (client) =>
		client.query(
			`DELETE FROM factory_workflows
			 WHERE workspace_id = $1 AND factory_id = $2 AND id = $3`,
			[workspace_id, factory_id, attachment_id],
		),
	);
}
