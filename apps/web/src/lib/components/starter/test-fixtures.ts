/** A starter, its changes and its outcomes, for the starter component tests. */
import type {
	StarterChange,
	StarterOverview,
	VersionChange,
} from '@werkerai/domain';

const member = {
	instructions: 'Work carefully.',
	model_id: 'model',
	allowed_tools: [],
};

export const reviewer_change: VersionChange = {
	part: { kind: 'member', label: 'Reviewer' },
	field: 'responsibilities',
	kind: 'changed',
	before: 'Check facts',
	after: 'Check facts and accessibility',
	lines: null,
};

export const starter: StarterOverview = {
	id: 'starter-1',
	name: 'Briefing team',
	description: 'Writes and checks a weekly briefing.',
	is_default: false,
	updated_at: '2026-11-24 10:00:00+00',
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	teams: [{ name: 'Team', purpose: '' }],
	members: [
		{
			...member,
			role: 'lead',
			name: 'Team Lead',
			responsibilities: 'Plans the briefing',
		},
		{
			...member,
			role: 'member',
			team: 'Team',
			name: 'Reviewer',
			responsibilities: 'Check facts',
		},
	],
	outcomes: {
		factories: 2,
		finished: 12,
		done: 9,
		succeeded: 0.75,
		cost_typical: 0.42,
		complete: true,
		enough: true,
	},
	drift: [],
};

export const change: StarterChange = {
	id: 'change-1',
	target: { kind: 'starter', id: 'starter-1' },
	auto_apply: false,
	run_id: 'run-1',
	request: 'make the reviewer also check accessibility',
	status: 'working',
	proposal: null,
	changes: [],
	stale: false,
	error: null,
	requested_by: 'ada@example.com',
	created_at: '2026-11-27 10:00:00+00',
};
