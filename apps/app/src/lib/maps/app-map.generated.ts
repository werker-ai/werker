// Generated from tools/checks/policy.ts by `pnpm docs:maps`; do not edit.
export const app_map = {
	'@werkerai/domain': {
		depends_on: [],
		owns: [],
		runtime_agnostic: true,
	},
	'@werkerai/rules': {
		depends_on: ['@werkerai/domain'],
		owns: [],
		runtime_agnostic: true,
	},
	'@werkerai/db': {
		depends_on: ['@werkerai/domain'],
		owns: ['pg'],
		runtime_agnostic: false,
	},
	'@werkerai/connections': {
		depends_on: ['@werkerai/domain', '@werkerai/rules'],
		owns: [
			'@earendil-works/pi-ai',
			'nodemailer',
			'e2b',
			'@daytona/sdk',
		],
		runtime_agnostic: false,
	},
	'@werkerai/auth': {
		depends_on: ['@werkerai/domain', '@werkerai/db'],
		owns: ['better-auth'],
		runtime_agnostic: false,
	},
	'@werkerai/core': {
		depends_on: [
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/db',
			'@werkerai/connections',
			'@werkerai/auth',
		],
		owns: [],
		runtime_agnostic: false,
	},
	'@werkerai/runtime': {
		depends_on: [
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/db',
			'@werkerai/connections',
		],
		owns: ['@earendil-works/pi-codemode', '@earendil-works/*'],
		runtime_agnostic: false,
	},
	'@werkerai/scripts': {
		depends_on: ['@werkerai/domain'],
		owns: ['@earendil-works/pi-codemode'],
		runtime_agnostic: false,
	},
	'@werkerai/ui': {
		depends_on: [],
		owns: [],
		runtime_agnostic: false,
	},
	'@werkerai/app': {
		depends_on: [
			'@werkerai/core',
			'@werkerai/domain',
			'@werkerai/rules',
			'@werkerai/scripts',
			'@werkerai/ui',
		],
		owns: ['tmcp', '@tmcp/*'],
		runtime_agnostic: false,
	},
	'@werkerai/worker': {
		depends_on: [
			'@werkerai/runtime',
			'@werkerai/core',
			'@werkerai/domain',
		],
		owns: [],
		runtime_agnostic: false,
	},
	'@werkerai/cli': {
		depends_on: ['@werkerai/domain'],
		owns: ['citty'],
		runtime_agnostic: false,
	},
	'@werkerai/site': {
		depends_on: ['@werkerai/ui', '@werkerai/rules'],
		owns: [],
		runtime_agnostic: false,
	},
} as const;
