import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
	contents_line,
	probe_script,
	read_probe,
} from './probe-script.ts';

const alpine_node = `os=Alpine Linux v3.21
cmd=node
cmd=npm
cmd=yarn
cmd=apk
cmd=wget
cmd=tar
cmd=unzip
ver=node v22.11.0
npm=corepack
npm=npm
probe=done
`;

const debian_python = `os=Debian GNU/Linux 12 (bookworm)
cmd=python3
cmd=pip
cmd=pip3
cmd=apt-get
cmd=git
cmd=curl
cmd=bash
cmd=tar
ver=python3 Python 3.13.1
py=numpy
py=pandas
py=matplotlib
probe=done
`;

describe('read_probe', () => {
	it('reads the system, commands, versions and packages', () => {
		expect(read_probe(debian_python)).toEqual({
			os: 'Debian GNU/Linux 12 (bookworm)',
			commands: [
				'python3',
				'pip',
				'pip3',
				'apt-get',
				'git',
				'curl',
				'bash',
				'tar',
			],
			versions: { python3: '3.13.1' },
			python_modules: ['numpy', 'pandas', 'matplotlib'],
			npm_packages: [],
		});
	});

	it('leaves npm itself out of the global packages', () => {
		expect(read_probe(alpine_node)?.npm_packages).toEqual([]);
		expect(
			read_probe(`${alpine_node}npm=typescript\nnpm=@scope/tool\n`)
				?.npm_packages,
		).toEqual(['typescript', '@scope/tool']);
	});

	it('takes nothing from a probe that did not finish', () => {
		expect(read_probe('os=Alpine Linux\ncmd=node\n')).toBeNull();
		expect(read_probe('sh: not found')).toBeNull();
	});

	it('ignores a version line without a version', () => {
		expect(
			read_probe('cmd=java\nver=java sh: java: not found\nprobe=done')
				?.versions,
		).toEqual({});
	});
});

describe('contents_line', () => {
	it('says what a Node image has and that it has no Python', () => {
		expect(contents_line(read_probe(alpine_node)!)).toBe(
			'Alpine Linux v3.21. Languages: node 22.11.0. Package managers: npm, yarn, apk. Tools: wget, unzip, tar. Not installed: python3, git, curl.',
		);
	});

	it('names the Python packages found', () => {
		expect(contents_line(read_probe(debian_python)!)).toBe(
			'Debian GNU/Linux 12 (bookworm). Languages: python3 3.13.1. Package managers: pip, pip3, apt-get. Python packages: numpy, pandas, matplotlib. Tools: git, curl, bash, tar. Not installed: node.',
		);
	});

	it('names the usual Python packages only as not installed when Python lacks them', () => {
		expect(
			contents_line(
				read_probe(
					'cmd=python3\nver=python3 Python 3.12.0\npy=numpy\nprobe=done',
				)!,
			),
		).toBe(
			'Languages: python3 3.12.0. Python packages: numpy. Not installed: node, git, curl, pandas, matplotlib.',
		);
	});

	it('says when no language was found', () => {
		expect(contents_line(read_probe('probe=done')!)).toBe(
			'Languages: none found. Not installed: python3, node, git, curl.',
		);
	});
});

describe('probe_script', () => {
	it('runs under sh on this machine and reads back', () => {
		const output = execFileSync('sh', ['-c', probe_script], {
			encoding: 'utf8',
		});

		const found = read_probe(output);

		// The tests run on Node, so the probe must find it.
		expect(found?.commands).toContain('node');
		expect(found?.versions['node']).toMatch(/^\d+\.\d+/);
		// It starts every language it finds, which is slow on a busy runner.
	}, 30_000);
});
