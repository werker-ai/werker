import { describe, expect, it } from 'vitest';
import {
	image_has,
	images_with,
	rerun_problems,
	run_problems,
	type RunEvidence,
} from './checks.ts';

const node = {
	image: 'node:22-alpine',
	contents:
		'Alpine Linux. Languages: node 22.1. Not installed: python3, git.',
};

const data = {
	image: 'data:1',
	contents:
		'Debian 12. Languages: python3 3.12. Python packages: numpy, pandas, matplotlib. Not installed: node.',
};

const images = [node, data, { image: 'new:1', contents: null }];

const done: RunEvidence = {
	status: 'done',
	text: 'The sum is 1275.',
	picked: 'data:1',
	started_from: 'data:1',
	kept: ['numbers.csv', 'chart.png'],
};

describe('image_has', () => {
	it('counts only what is installed', () => {
		expect(image_has(data.contents, 'pandas')).toBe(true);
		expect(image_has(data.contents, 'node')).toBe(false);
		expect(image_has(node.contents, 'node')).toBe(true);
		expect(image_has(node.contents, 'python3')).toBe(false);
		expect(image_has(null, 'node')).toBe(false);
	});

	it('matches whole words', () => {
		expect(image_has('Languages: python3 3.12.', 'python')).toBe(
			false,
		);
	});
});

describe('images_with', () => {
	it('lists the images found to have a word', () => {
		expect(
			images_with(images, 'matplotlib').map((image) => image.image),
		).toEqual(['data:1']);
	});
});

describe('run_problems', () => {
	const test = {
		uses: 'pandas',
		keeps: ['.csv'],
		contains: ['1275'],
	};

	it('passes a run that planned, started from and used the right image', () => {
		expect(
			run_problems(test, done, images, 'node:22-alpine'),
		).toEqual([]);
	});

	it('takes no pick as the default image', () => {
		expect(
			run_problems(
				{ uses: 'node' },
				{ ...done, picked: null, started_from: 'node:22-alpine' },
				images,
				'node:22-alpine',
			),
		).toEqual([]);
	});

	it('says each thing that is wrong', () => {
		expect(
			run_problems(
				test,
				{
					status: 'failed',
					text: 'python3: not found',
					picked: null,
					started_from: 'node:22-alpine',
					kept: [],
				},
				images,
				'node:22-alpine',
			),
		).toEqual([
			'ended failed',
			'the plan picked node:22-alpine, which was not found to have pandas',
			'kept no .csv file',
			'the result does not contain 1275',
		]);
	});

	it('catches a sandbox that started from another image than planned', () => {
		expect(
			run_problems(
				{},
				{ ...done, started_from: 'node:22-alpine' },
				images,
				'node:22-alpine',
			),
		).toEqual([
			'the sandbox started from node:22-alpine, not the planned data:1',
		]);
		expect(
			run_problems(
				{},
				{ ...done, started_from: null },
				images,
				'node:22-alpine',
			),
		).toEqual(['no sandbox was created']);
	});
});

describe('a file with either of two endings', () => {
	it('is met by one of them and missed by neither', () => {
		const test = { keeps: ['.png|.svg'] };

		expect(
			run_problems(
				test,
				{ ...done, kept: ['chart.svg'] },
				images,
				'node:22-alpine',
			),
		).toEqual([]);
		expect(
			run_problems(
				test,
				{ ...done, kept: ['numbers.csv'] },
				images,
				'node:22-alpine',
			),
		).toEqual(['kept no .png or .svg file']);
	});
});

describe('rerun_problems', () => {
	it('passes a second run on the image the first planned', () => {
		expect(rerun_problems(done, done, 'node:22-alpine')).toEqual([]);
	});

	it('catches a second run that lost the image', () => {
		expect(
			rerun_problems(
				done,
				{ status: 'failed', started_from: 'node:22-alpine' },
				'node:22-alpine',
			),
		).toEqual([
			'ended failed',
			'the sandbox started from node:22-alpine, not the saved data:1',
		]);
	});
});
