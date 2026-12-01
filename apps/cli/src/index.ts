#!/usr/bin/env node
import { defineCommand, runMain } from 'citty';
import package_json from '../package.json' with { type: 'json' };
import { answer } from './commands/answer.ts';
import { call } from './commands/call.ts';
import { context, guide } from './commands/context.ts';
import { factory } from './commands/factory.ts';
import { files } from './commands/files.ts';
import { login, logout, whoami } from './commands/login.ts';
import { run } from './commands/run.ts';
import { runs } from './commands/runs.ts';

void runMain(
	defineCommand({
		meta: {
			name: 'werker',
			version: package_json.version,
			description:
				'Start and manage Werker agents, workflows and factories. An agent should read werker guide first.',
		},
		subCommands: {
			login,
			logout,
			whoami,
			guide,
			context,
			run,
			runs,
			answer,
			files,
			factory,
			call,
		},
	}),
);
