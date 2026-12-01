import type { RunFile } from '@werkerai/domain';
import { createContext } from 'svelte';

/** The run whose files ```file blocks and links can show. */
export type MarkdownFiles = {
	readonly run_id: string | null;
	readonly files: readonly RunFile[];
};

export const [get_markdown_files, set_markdown_files] =
	createContext<MarkdownFiles>();
