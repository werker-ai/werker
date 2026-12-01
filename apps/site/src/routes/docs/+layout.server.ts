import { doc_links } from '#lib/server/docs.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({ docs: doc_links });
