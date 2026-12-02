import type {
	GeneratedWorkflow,
	PlanNeed,
	ToolName,
} from '@werkerai/domain';
import {
	offered_abilities,
	plan_problems,
	plan_readiness,
	schedule_problems,
	setup_text,
	unsupported_parts,
	web_readers,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const plan: GeneratedWorkflow = {
	kind: 'agent',
	name: 'Price watch',
	agents: [{ name: 'Watcher', instructions: 'Watch prices.' }],
	steps: [
		{
			name: 'Check',
			agent: 'Watcher',
			instructions: 'Check prices.',
		},
	],
};

const need = (change: Partial<PlanNeed>): PlanNeed => ({
	ability: 'shell',
	hosts: [],
	connection: null,
	service: null,
	...change,
});

const daily = {
	every: 'day',
	minute: 0,
	hour: 9,
	weekday: 1,
	time_zone: 'Europe/London',
} as const;

const connections = [
	{ id: 'slack', adapter: 'http' },
	{ id: 'linear', adapter: 'mcp' },
];

test('a plan with no schedule, needs or unsupported parts has no problems', () => {
	expect(plan_problems(plan, [])).toEqual([]);
});

test('planned parts can be named as unsupported, not as needs', () => {
	expect(offered_abilities).toContain('web');
	expect(offered_abilities).not.toContain('memory');
	expect(unsupported_parts).toEqual([
		'event',
		'standing_input',
		'memory',
		'file_input',
		'delivery',
		'other',
	]);
});

test('a schedule must be one the database can keep', () => {
	expect(schedule_problems(daily)).toEqual([]);
	expect(
		plan_problems(
			{
				...plan,
				schedule: { ...daily, hour: 24, time_zone: 'Nowhere' },
			},
			[],
		),
	).toEqual([
		'The hour must be from 0 to 23.',
		'Unknown time zone Nowhere.',
	]);
});

test('web lists host names, or none when the description names no site', () => {
	expect(
		plan_problems({ ...plan, needs: [need({ ability: 'web' })] }, []),
	).toEqual([]);
	expect(
		plan_problems(
			{
				...plan,
				needs: [
					need({ ability: 'web', hosts: ['https://example.com/x'] }),
				],
			},
			[],
		)[0],
	).toContain('not a host name');
	expect(
		plan_problems(
			{
				...plan,
				needs: [need({ ability: 'web', hosts: ['example.com'] })],
			},
			[],
		),
	).toEqual([]);
});

test('a service need names a saved connection of the right kind, or the service', () => {
	const problems = (change: Partial<PlanNeed>) =>
		plan_problems({ ...plan, needs: [need(change)] }, connections);

	expect(problems({ ability: 'http_service' })[0]).toContain(
		'must name a saved connection',
	);
	expect(
		problems({ ability: 'http_service', connection: 'slack' }),
	).toEqual([]);
	expect(
		problems({ ability: 'http_service', service: 'Email' }),
	).toEqual([]);
	expect(
		problems({ ability: 'http_service', connection: 'gone' })[0],
	).toContain('not saved here');
	expect(
		problems({ ability: 'mcp_service', connection: 'slack' })[0],
	).toContain('does not give mcp_call_tool');
});

test('an unsupported part is a planned one and says what it affects', () => {
	expect(
		plan_problems(
			{
				...plan,
				unsupported: [
					{ part: 'memory', what: 'Compare with yesterday.' },
					{ part: 'teleport', what: '' },
				],
			},
			[],
		),
	).toHaveLength(2);
});

test('readiness says what each need is missing', () => {
	const bare = {
		tools: ['codemode', 'finish_step'] as const,
		sandbox: null,
		connections: [],
	};

	expect(
		plan_readiness(
			[
				need({ ability: 'shell' }),
				need({ ability: 'web', hosts: ['example.com'] }),
				need({ ability: 'classify' }),
				need({ ability: 'http_service', service: 'Email' }),
			],
			bare,
		).map((state) => state.missing),
	).toEqual(['sandbox', 'sandbox', 'classifier', 'connection']);

	const online = {
		tools: [
			'codemode',
			'finish_step',
			'classify',
			'shell',
			'connections_list',
			'connection_request',
		] as const,
		sandbox: {
			network: 'gateway' as const,
			allowed_hosts: ['.example.com', 'api.other.test'],
		},
		connections,
	};

	expect(
		plan_readiness(
			[
				need({ ability: 'shell' }),
				need({
					ability: 'web',
					hosts: ['example.com', 'shop.example.com'],
				}),
				need({ ability: 'web', hosts: ['elsewhere.test'] }),
				need({ ability: 'classify' }),
				need({ ability: 'http_service', connection: 'slack' }),
			],
			online,
		).map((state) => state.missing ?? 'ready'),
	).toEqual(['ready', 'ready', 'hosts', 'ready', 'ready']);

	expect(
		plan_readiness(
			[need({ ability: 'web', hosts: ['example.com'] })],
			{
				...online,
				sandbox: { network: 'none', allowed_hosts: [] },
			},
		)[0]?.missing,
	).toBe('network');

	// Daytona: the network reaches the allowed sites, but no gateway
	// holds keys for the sandbox.
	expect(
		plan_readiness(
			[
				need({ ability: 'web', hosts: ['example.com'] }),
				need({ ability: 'provider_api' }),
			],
			{
				...online,
				sandbox: { ...online.sandbox, key_references: false },
			},
		).map((state) => state.missing ?? 'ready'),
	).toEqual(['ready', 'keys']);

	// A hosted sandbox with an open network reaches any site, listed
	// or not, and still has no keys.
	expect(
		plan_readiness(
			[
				need({ ability: 'web', hosts: ['not-listed.example.org'] }),
				need({ ability: 'provider_api' }),
			],
			{
				...online,
				sandbox: {
					network: 'open',
					allowed_hosts: [],
					key_references: false,
				},
			},
		).map((state) => state.missing ?? 'ready'),
	).toEqual(['ready', 'keys']);
});

test('a run waiting for setup says what is not set up', () => {
	const text = setup_text([
		{
			ability: 'web',
			hosts: ['example.com'],
			connection: null,
			service: null,
			ready: false,
			missing: 'sandbox',
		},
		{
			ability: 'http_service',
			hosts: [],
			connection: null,
			service: 'Slack',
			ready: false,
			missing: 'connection',
		},
		{
			ability: 'classify',
			hosts: [],
			connection: null,
			service: null,
			ready: true,
		},
	]);

	expect(text).toContain('Not created yet.');
	expect(text).toContain('Slack');
	expect(text).not.toContain('classif');
});

const tavily = { id: 'c-tavily', adapter: 'http', service: 'tavily' };
const brave = { id: 'c-brave', adapter: 'http', service: 'brave' };
const plain = { id: 'c-plain', adapter: 'http' };

const web_need = (
	ability: PlanNeed['ability'],
	connection: string | null,
	hosts: string[] = [],
): PlanNeed => ({ ability, hosts, connection, service: null });

const no_sandbox = (
	connections: Parameters<typeof plan_readiness>[1]['connections'],
) => ({
	tools: [
		'codemode',
		'finish_step',
		'connection_request',
	] satisfies ToolName[],
	sandbox: null,
	connections,
});

test('web search needs a connection whose service offers it', () => {
	const searching = (connection: string | null) => ({
		...plan,
		needs: [web_need('web_search', connection)],
	});

	expect(plan_problems(searching('c-tavily'), [tavily])).toEqual([]);
	expect(plan_problems(searching('c-plain'), [plain])).toHaveLength(
		1,
	);
	expect(plan_problems(searching(null), [tavily])).toHaveLength(1);
	expect(
		plan_readiness(
			[web_need('web_search', 'c-tavily')],
			no_sandbox([tavily]),
		),
	).toMatchObject([{ ready: true }]);
	expect(
		plan_readiness(
			[web_need('web_search', 'c-gone')],
			no_sandbox([]),
		),
	).toMatchObject([{ ready: false, missing: 'connection' }]);
});

test('pages can be read through a connected service, without a sandbox', () => {
	const reading = (connection: string | null) => ({
		...plan,
		needs: [web_need('web', connection, ['example.com'])],
	});

	expect(plan_problems(reading('c-tavily'), [tavily])).toEqual([]);
	// Brave searches; it does not fetch pages.
	expect(plan_problems(reading('c-brave'), [brave])).toHaveLength(1);
	expect(
		plan_readiness(
			[web_need('web', 'c-tavily', ['example.com'])],
			no_sandbox([tavily]),
		),
	).toMatchObject([{ ready: true }]);
	expect(
		plan_readiness(
			[web_need('web', null, ['example.com'])],
			no_sandbox([tavily]),
		),
	).toMatchObject([{ ready: false, missing: 'sandbox' }]);
});

test('offers connected page readers for a web need the sandbox cannot meet', () => {
	const connections = [
		{ id: 'crawl', adapter: 'http', service: 'firecrawl' },
		{ id: 'search', adapter: 'http', service: 'linkup' },
		{ id: 'chat', adapter: 'http', service: null },
	];

	const facts = { tools: [], sandbox: null, connections };

	const readers = (needs: PlanNeed[]) =>
		web_readers(plan_readiness(needs, facts), connections).map(
			(connection) => connection.id,
		);

	expect(
		readers([need({ ability: 'web', hosts: ['example.com'] })]),
	).toEqual(['crawl']);
	// Already routed through a connection, or no web need: nothing to offer.
	expect(
		readers([need({ ability: 'web', connection: 'crawl' })]),
	).toEqual([]);
	expect(readers([need({ ability: 'shell' })])).toEqual([]);
});
