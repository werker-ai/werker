import type { WorkflowRequest } from '@werkerai/domain';
import { has_workflow_instructions } from '@werkerai/rules';

export function prepare_workflow_request(
	instructions: string,
): WorkflowRequest {
	const request = { instructions: instructions.trim() };

	if (!has_workflow_instructions(request)) {
		throw new TypeError('Workflow instructions must not be empty.');
	}

	return request;
}
