import type { WorkflowRequest } from '@werkerai/domain';

export function has_workflow_instructions(request: WorkflowRequest) {
	return request.instructions.trim().length > 0;
}
