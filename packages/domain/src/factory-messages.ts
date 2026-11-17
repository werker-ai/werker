export type FactoryMessage = {
	id: string;
	thread_id: string;
	author: 'user' | 'agent';
	author_agent_id: string | null;
	recipient_agent_id: string | null;
	content: string;
	run_id: string | null;
	terminal_status: 'failed' | 'cancelled' | 'empty' | null;
	/** Run that produced this message, if distinct from the addressed run. */
	source_run_id: string | null;
	artifacts: { id: string; name: string; run_id: string }[];
	created_at: string;
};
