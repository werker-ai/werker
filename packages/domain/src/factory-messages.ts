import type { RunStatus } from './runs.ts';

/** One message in a factory room. */
export type FactoryMessage = {
	id: string;
	thread_id: string;
	author: 'user' | 'agent';
	author_agent_id: string | null;
	/** The members it addresses; each of them is given a turn. */
	recipients: string[];
	content: string;
	/** The turn that wrote an agent's message. */
	run_id: string | null;
	artifacts: { id: string; name: string; run_id: string }[];
	/** The room the turn that wrote this opened, when it opened one. */
	opened_room: { id: string; subject: string } | null;
	created_at: string;
};

/** A member's turn in a room: the run answering one message. */
export type FactoryTurn = {
	run_id: string;
	agent_id: string;
	/** The message this turn answers. */
	message_id: string;
	/** The turn of the member who asked and waits for this reply. */
	parent_run_id: string | null;
	/** The message did not address this member; it only read it. */
	listening: boolean;
	status: RunStatus;
	/** The question it stopped to ask the user, while it waits. */
	needs: string | null;
	resumes: number;
};
