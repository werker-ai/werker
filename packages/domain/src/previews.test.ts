import { expect, test } from 'vitest';
import {
	live_preview_statuses,
	preview_file,
	preview_is_live,
	preview_link,
	preview_statuses,
	project_excluded_folders,
} from './index.ts';

const own = 'https://werker.example';

test('a preview address is a link only on another origin than Werker’s', () => {
	expect(
		preview_link('https://8080-abc.sbx.provider.example', own),
	).toBe('https://8080-abc.sbx.provider.example/');
	expect(preview_link('http://203.0.113.5:3000/a?b=1', own)).toBe(
		'http://203.0.113.5:3000/a?b=1',
	);
	// Werker's own origin would get Werker's cookies.
	expect(
		preview_link('https://werker.example/files', own),
	).toBeNull();
	expect(preview_link('https://WERKER.example:443/', own)).toBeNull();
});

test('anything that is not an http address is never a link', () => {
	expect(preview_link(null, own)).toBeNull();
	expect(preview_link('', own)).toBeNull();
	expect(preview_link('not a url', own)).toBeNull();
	expect(preview_link('javascript:alert(1)', own)).toBeNull();
	expect(preview_link('data:text/html,hi', own)).toBeNull();
});

test('a preview is live until it is stopped, expires or fails', () => {
	expect(preview_statuses.filter(preview_is_live)).toEqual([
		...live_preview_statuses,
	]);
	expect(preview_is_live('failed')).toBe(false);
});

test('the preview file is saved with the project: it is in no folder that is left out', () => {
	expect(preview_file).not.toContain('/');
	expect(project_excluded_folders).not.toContain(preview_file);
});
