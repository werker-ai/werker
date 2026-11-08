import type { WorkflowRequest } from '@werker/domain';

export function has_workflow_instructions(request: WorkflowRequest) {
	return request.instructions.trim().length > 0;
}
