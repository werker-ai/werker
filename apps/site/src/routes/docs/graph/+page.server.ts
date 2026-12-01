import { doc_edges } from '#lib/server/docs.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ edges: doc_edges });
