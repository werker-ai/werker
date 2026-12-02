import type { DirectiveProps } from '#lib/markdown/markdown.js';
import type { Component } from 'svelte';
import FileDirective from './file-directive.svelte';

/**
 * The components markdown can place with a leaf directive on a line of
 * its own, such as `::file[report.csv]`, by directive name. A name
 * that is not here shows as its source text.
 */
export const leaf_directives: ReadonlyMap<
	string,
	Component<DirectiveProps>
> = new Map([['file', FileDirective]]);
