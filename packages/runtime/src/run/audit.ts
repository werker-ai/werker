import type { SandboxChange } from '@werkerai/connections';
import { record_audit_event } from '@werkerai/db';
import type { AuditEventInput } from '@werkerai/domain';
import type { ShellRan } from '../tools/capabilities.ts';
import type { ServiceCall } from '../tools/service-tools.ts';
import type { RunScope } from './scope.ts';

// What a run did that costs money or touches the outside world goes
// to the workspace's audit log. Never worth failing a run over.

/** Writes an audit event for the run's workspace, without waiting. */
export function audit(scope: RunScope, event: AuditEventInput) {
	void record_audit_event(scope.db, scope.workspace_id, event);
}

/** A run as an audit event names it. */
export function run_entity(run_id: string) {
	return {
		type: 'run',
		id: run_id,
		label: run_id.slice(0, 8),
	} as const;
}

/** What an audit event says about the sandbox it concerns. */
export type SandboxFacts = {
	adapter: string;
	image: string;
	cpus: number | null;
	memory_mb: number | null;
	network: string;
};

/**
 * The run's sandbox was created, started, stopped or deleted.
 * `sandbox_name` is the run's ID until the sandbox has a name.
 */
export function sandbox_changed(
	change: SandboxChange,
	run_id: string,
	sandbox_name: string,
	facts: SandboxFacts,
): AuditEventInput {
	const run = run_entity(run_id);

	return {
		action: `sandbox.${change}`,
		source: 'system',
		message: `Sandbox ${change} for run ${run.label}.`,
		entities: [
			{
				type: 'sandbox',
				id: sandbox_name,
				label: sandbox_name,
				role: 'primary',
			},
			run,
		],
		data: facts,
	};
}

/** A step called a connected service or an MCP tool. */
export function service_called(
	call: ServiceCall,
	run_id: string,
): AuditEventInput {
	return {
		action:
			call.tool === 'mcp_call_tool' ? 'mcp.called' : 'service.called',
		source: 'agent',
		level: call.failed ? 'warning' : 'info',
		message: `${call.connection.name ?? call.connection.adapter}: ${call.what}${call.failed ? ' failed' : ''}.`,
		entities: [
			{
				type: 'connection',
				id: call.connection.id,
				label: call.connection.name ?? call.connection.adapter,
				role: 'primary',
			},
			run_entity(run_id),
		],
		data: {
			adapter: call.connection.adapter,
			service: call.connection.config.service ?? null,
			what: call.what,
			status: call.status,
			duration_ms: call.duration_ms,
		},
	};
}

/** A step ran a shell command; `sandbox_name` is null without a sandbox. */
export function shell_ran(
	ran: ShellRan,
	run_id: string,
	sandbox_name: string | null,
): AuditEventInput {
	return {
		action: 'shell.ran',
		source: 'agent',
		level: ran.exit_code === null ? 'warning' : 'info',
		message:
			ran.exit_code === null
				? 'A shell command was cut off.'
				: `A shell command exited ${ran.exit_code} after ${(ran.duration_ms / 1000).toFixed(1)} s.`,
		entities: [
			{ ...run_entity(run_id), role: 'primary' },
			...(sandbox_name === null
				? []
				: [
						{
							type: 'sandbox' as const,
							id: sandbox_name,
							label: sandbox_name,
						},
					]),
		],
		data: {
			command: ran.command.slice(0, 500),
			exit_code: ran.exit_code,
			duration_ms: ran.duration_ms,
		},
	};
}
