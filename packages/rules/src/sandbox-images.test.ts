import type { SandboxImage } from '@werkerai/domain';
import { describe, expect, it } from 'vitest';
import {
	image_note,
	image_reference_problem,
	images_brief,
	offered_images,
	only_default_image,
	picked_image,
	run_image,
} from './sandbox-images.ts';

const listed = (
	image: string,
	part: Partial<SandboxImage> = {},
): SandboxImage => ({
	image,
	is_default: false,
	contents: null,
	probed_at: null,
	probe_error: null,
	probing: false,
	...part,
});

const node = listed('node:22-alpine', {
	is_default: true,
	contents:
		'Alpine Linux. Languages: node 22.11. Not installed: python3.',
});

const python = listed('python:3.13-slim', {
	contents: 'Debian 12. Languages: python 3.13. Not installed: node.',
});

describe('image_reference_problem', () => {
	it('accepts registry paths, tags and digests', () => {
		for (const image of [
			'node:22-alpine',
			'python:3.13-slim',
			'ghcr.io/astral-sh/uv:0.5-python3.13-bookworm',
			'localhost:5000/tools/data',
			`node@sha256:${'a'.repeat(64)}`,
		])
			expect(image_reference_problem(image)).toBeNull();
	});

	it('refuses an empty one, spaces and shell characters', () => {
		expect(image_reference_problem('  ')).toBe(
			'An image is required.',
		);
		expect(image_reference_problem('node 22')).toContain(
			'not an image reference',
		);
		expect(image_reference_problem('node;rm -rf /')).toContain(
			'not an image reference',
		);
		expect(image_reference_problem('-v/host:/x')).toContain(
			'not an image reference',
		);
		expect(image_reference_problem('a'.repeat(256))).toContain(
			'at most 255',
		);
	});
});

describe('offered_images', () => {
	it('keeps the default and images a probe has read', () => {
		expect(
			offered_images([
				listed('node:22-alpine', { is_default: true }),
				python,
				listed('never:started'),
			]).map((image) => image.image),
		).toEqual(['node:22-alpine', 'python:3.13-slim']);
	});
});

describe('images_brief', () => {
	it('lists each image with what was found and how to pick', () => {
		const brief = images_brief(offered_images([node, python]));

		expect(brief).toContain(
			'- node:22-alpine (the default): Alpine Linux.',
		);
		expect(brief).toContain('- python:3.13-slim: Debian 12.');
		expect(brief).toContain('Set sandbox_image in define_workflow');
	});

	it('does not ask for a pick when there is one image', () => {
		const brief = images_brief(offered_images([node]));

		expect(brief).toContain('Every sandbox starts from it.');
		expect(brief).not.toContain('Set sandbox_image');
	});

	it('says when the default was not probed', () => {
		expect(
			images_brief(
				offered_images([
					listed('node:22-alpine', { is_default: true }),
				]),
			),
		).toContain('not probed yet');
	});

	it('is empty without images', () => {
		expect(images_brief([])).toBe('');
	});
});

describe('picked_image', () => {
	const offered = offered_images([node, python]);

	it('takes nothing, or the default, as the default', () => {
		expect(picked_image(undefined, offered)).toEqual({ image: null });
		expect(picked_image(' ', offered)).toEqual({ image: null });
		expect(picked_image('node:22-alpine', offered)).toEqual({
			image: null,
		});
	});

	it('matches a listed image whatever its case', () => {
		expect(picked_image(' Python:3.13-slim ', offered)).toEqual({
			image: 'python:3.13-slim',
		});
	});

	it('refuses an image that is not offered, naming those that are', () => {
		const { image, problem } = picked_image('ubuntu:24.04', offered);

		expect(image).toBeNull();
		expect(problem).toContain('node:22-alpine, python:3.13-slim');
	});

	it('refuses any image when the run has no sandbox', () => {
		expect(picked_image('python:3.13-slim', []).problem).toContain(
			'no sandbox',
		);
	});
});

describe('run_image', () => {
	it('uses the picked image while it is listed', () => {
		expect(
			run_image('python:3.13-slim', [node, python], 'node:22-alpine'),
		).toEqual({ image: 'python:3.13-slim' });
	});

	it('uses the default when nothing was picked', () => {
		expect(run_image(null, [node, python], 'node:22-alpine')).toEqual(
			{
				image: 'node:22-alpine',
			},
		);
	});

	it('falls back to the default when the pick was removed', () => {
		expect(
			run_image('python:3.13-slim', [node], 'node:22-alpine'),
		).toEqual({
			image: 'node:22-alpine',
			replaced: 'python:3.13-slim',
		});
	});
});

describe('only_default_image', () => {
	it('holds when the default is the only image listed', () => {
		expect(only_default_image([node], 'node:22-alpine')).toBe(true);
	});

	it('holds when nothing is listed', () => {
		expect(only_default_image([], 'node:22-alpine')).toBe(true);
	});

	it('fails when a plan could pick another image', () => {
		expect(only_default_image([node, python], 'node:22-alpine')).toBe(
			false,
		);
	});
});

describe('image_note', () => {
	it('tells the agent what its image has', () => {
		const note = image_note('python:3.13-slim', [node, python]);

		expect(note).toContain('the image python:3.13-slim');
		expect(note).toContain('Languages: python 3.13.');
	});

	it('says nothing for an image that was not probed', () => {
		expect(image_note('never:started', [node])).toBeNull();
	});
});
