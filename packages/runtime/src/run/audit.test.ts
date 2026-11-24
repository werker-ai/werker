import { expect, test } from 'vitest';
import {
	run_entity,
	sandbox_changed,
	service_called,
	shell_ran,
} from './audit.ts';

const run_id = '00000000-0000-4000-8000-000000000001';
const run = { type: 'run', id: run_id, label: '00000000' };

const facts = {
	adapter: 'docker-gvisor',
	image: 'node:24',
	cpus: 2,
	memory_mb: 1024,
	network: 'gateway',
};

const connection = {
	id: 'slack',
	adapter: 'http',
	name: 'Slack',
	config: { service: 'slack' },
};

test('a run is named by the first eight characters of its ID', () => {
	expect(run_entity(run_id)).toEqual(run);
});

test('a sandbox change names the sandbox first, then the run, with the sandbox facts', () => {
	expect(
		sandbox_changed('created', run_id, 'werker-1', facts),
	).toEqual({
		action: 'sandbox.created',
		source: 'system',
		message: 'Sandbox created for run 00000000.',
		entities: [
			{
				type: 'sandbox',
				id: 'werker-1',
				label: 'werker-1',
				role: 'primary',
			},
			run,
		],
		data: facts,
	});
});

test('a service call that worked is information about its connection', () => {
	expect(
		service_called(
			{
				tool: 'connection_request',
				connection,
				what: 'POST /chat.postMessage',
				status: 200,
				failed: false,
				duration_ms: 120,
			},
			run_id,
		),
	).toEqual({
		action: 'service.called',
		source: 'agent',
		level: 'info',
		message: 'Slack: POST /chat.postMessage.',
		entities: [
			{
				type: 'connection',
				id: 'slack',
				label: 'Slack',
				role: 'primary',
			},
			run,
		],
		data: {
			adapter: 'http',
			service: 'slack',
			what: 'POST /chat.postMessage',
			status: 200,
			duration_ms: 120,
		},
	});
});

test('a failed MCP call is a warning, with no service when the connection has none', () => {
	expect(
		service_called(
			{
				tool: 'mcp_call_tool',
				connection: { ...connection, adapter: 'mcp', config: {} },
				what: 'search',
				status: null,
				failed: true,
				duration_ms: 30,
			},
			run_id,
		),
	).toMatchObject({
		action: 'mcp.called',
		level: 'warning',
		message: 'Slack: search failed.',
		data: { adapter: 'mcp', service: null, status: null },
	});
});

test('a shell command that returned names the run first, then its sandbox', () => {
	expect(
		shell_ran(
			{ command: 'ls /work', exit_code: 2, duration_ms: 1234 },
			run_id,
			'werker-1',
		),
	).toEqual({
		action: 'shell.ran',
		source: 'agent',
		level: 'info',
		message: 'A shell command exited 2 after 1.2 s.',
		entities: [
			{ ...run, role: 'primary' },
			{ type: 'sandbox', id: 'werker-1', label: 'werker-1' },
		],
		data: { command: 'ls /work', exit_code: 2, duration_ms: 1234 },
	});
});

test('a shell command that was cut off is a warning, and at most 500 characters are kept', () => {
	const event = shell_ran(
		{ command: 'x'.repeat(600), exit_code: null, duration_ms: 50 },
		run_id,
		null,
	);

	expect(event).toMatchObject({
		level: 'warning',
		message: 'A shell command was cut off.',
		entities: [{ ...run, role: 'primary' }],
		data: { command: 'x'.repeat(500), exit_code: null },
	});
});
