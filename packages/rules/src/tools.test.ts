import {
	adapter_tools,
	configured_tools,
	generation_tools,
	ready_abilities,
	run_tools,
	tool_label,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const nothing = { bound: [], adapters: [], sandbox: null };

test('a workspace with nothing set up adds no tools', () => {
	expect(configured_tools(nothing)).toEqual([]);
	expect(run_tools(nothing)).toEqual(['codemode', 'finish_step']);
});

test('a bound classifier and a sandbox host each add their tool', () => {
	expect(
		configured_tools({
			bound: ['classify'],
			adapters: ['openai'],
			sandbox: { network: 'none' },
		}),
	).toEqual(['classify', 'classify_rows', 'shell']);
});

test('a shell binding without a sandbox host adds no shell', () => {
	expect(configured_tools({ ...nothing, bound: ['shell'] })).toEqual(
		[],
	);
});

test('each service connection adds the tools of its adapter', () => {
	expect(
		configured_tools({ ...nothing, adapters: ['http', 'mcp'] }),
	).toEqual([
		'connections_list',
		'connection_request',
		'mcp_list_tools',
		'mcp_call_tool',
	]);
});

test('git needs the sandbox gateway as well as a GitHub connection', () => {
	const github = { bound: [], adapters: ['github'] };

	expect(
		configured_tools({ ...github, sandbox: { network: 'none' } }),
	).toEqual(['shell', 'connections_list', 'connection_request']);
	expect(
		configured_tools({ ...github, sandbox: { network: 'gateway' } }),
	).toContain('github_git');
	// Daytona sandboxes cannot reach the gateway that carries Git.
	expect(
		configured_tools({
			...github,
			sandbox: { network: 'gateway', key_references: false },
		}),
	).not.toContain('github_git');
});

test('git is offered on a sandbox whose provider adds the GitHub token, when it has a network', () => {
	const github = { bound: [], adapters: ['github'] };
	const docker = { key_references: false, provider_git: true };

	for (const network of ['open', 'gateway'] as const)
		expect(
			configured_tools({
				...github,
				sandbox: { network, ...docker },
			}),
		).toContain('github_git');

	expect(
		configured_tools({
			...github,
			sandbox: { network: 'none', ...docker },
		}),
	).not.toContain('github_git');
	expect(
		configured_tools({
			bound: [],
			adapters: ['http'],
			sandbox: { network: 'open', ...docker },
		}),
	).not.toContain('github_git');
});

test('an unknown or model adapter gives a run no tools', () => {
	expect(adapter_tools('openai')).toEqual([]);
	expect(adapter_tools('nope')).toEqual([]);
});

test('labels a tool as name@version', () => {
	expect(tool_label('classify')).toBe('classify@1');
	expect(tool_label('connection_request')).toBe(
		'connection_request@1',
	);
});

test('abilities follow from the tools and the sandbox network', () => {
	expect(ready_abilities(run_tools(nothing), null)).toEqual([
		'code',
		'ask_user',
	]);

	const sandboxed = {
		...nothing,
		sandbox: { network: 'none' } as const,
	};

	expect(
		ready_abilities(run_tools(sandboxed), sandboxed.sandbox),
	).toEqual(['code', 'ask_user', 'shell', 'files']);

	const online = {
		bound: ['classify'],
		adapters: ['github', 'mcp'],
		sandbox: { network: 'gateway' } as const,
	};

	expect(ready_abilities(run_tools(online), online.sandbox)).toEqual([
		'code',
		'ask_user',
		'classify',
		'shell',
		'files',
		'web',
		'provider_api',
		'http_service',
		'mcp_service',
		'github_git',
	]);
});

test('the generator saves or asks, and nothing else, when nothing is connected', () => {
	expect(generation_tools([])).toEqual([
		'define_workflow',
		'request_details',
	]);
	expect(generation_tools(['classify', 'shell'])).toEqual([
		'define_workflow',
		'request_details',
	]);
});

test('the generator reads what is connected, and is given no tool that acts', () => {
	expect(
		generation_tools(
			configured_tools({
				bound: ['classify'],
				adapters: ['github', 'http', 'mcp'],
				sandbox: { network: 'gateway' },
			}),
		),
	).toEqual([
		'codemode',
		'connections_list',
		'mcp_list_tools',
		'define_workflow',
		'request_details',
	]);
});

test('web search and page reading are ready when a connected service offers them', () => {
	const given = run_tools({ ...nothing, adapters: ['http'] });

	expect(ready_abilities(given, null)).not.toContain('web_search');
	expect(ready_abilities(given, null, ['brave'])).toContain(
		'web_search',
	);
	expect(ready_abilities(given, null, ['brave'])).not.toContain(
		'web',
	);
	expect(ready_abilities(given, null, ['firecrawl'])).toContain(
		'web',
	);
});
