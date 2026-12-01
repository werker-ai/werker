import type { RunOutcomeLabel } from './outcomes.ts';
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
	/** The earlier turn of the same member this follow-up continues. */
	continues_run_id: string | null;
	/** The message did not address this member; it only read it. */
	listening: boolean;
	status: RunStatus;
	/** What the turn came to; null until labelled or when unsettled. */
	outcome?: RunOutcomeLabel | null;
	/** When its run started; null while it is queued. */
	started_at: string | null;
	/** The question it stopped to ask the user, while it waits. */
	needs: string | null;
	resumes: number;
};

/** A turn of a factory that is queued, running or waiting for an answer. */
export type FactoryActiveTurn = {
	run_id: string;
	agent_id: string;
	thread_id: string;
	/** The room's subject. */
	subject: string;
	status: 'queued' | 'running' | 'needs_input';
	listening: boolean;
	queued_at: string;
	started_at: string | null;
	/** The question it stopped to ask the user, while it waits. */
	needs: string | null;
	resumes: number;
	/** Who wrote the message it answers (null for the user), and its start. */
	answering: { author_agent_id: string | null; excerpt: string };
};

/** A member waiting for replies to what it asked. */
export type FactoryOpenAsk = {
	agent_id: string;
	thread_id: string;
	/** The members asked whose replies are still to come. */
	waiting_on: string[];
};

/** Where one room stands, for the factory's list of rooms. */
export type FactoryRoomState = {
	thread_id: string;
	/** A turn of it is queued or running. */
	working: boolean;
	/** Its turns waiting for the user's answer. */
	waiting: number;
	/**
	 * The latest message from the user or to the user (as the room's
	 * fold rule decides, apps/site/src/content/docs/engineering/factory-rooms.md); null when it has none.
	 */
	last: {
		author_agent_id: string | null;
		excerpt: string;
		created_at: string;
	} | null;
};

/** What a factory's team is doing now: its page's status strip. */
export type FactoryStatus = {
	turns: FactoryActiveTurn[];
	asks: FactoryOpenAsk[];
	rooms: FactoryRoomState[];
	/** What its runs cost, in US dollars, since the time asked. */
	cost: number;
	/** False while some run's sandbox or service cost is not counted. */
	cost_complete: boolean;
	/** The factory's project (`projects.factory_id`); null without one. */
	project: {
		id: string;
		name: string;
		head: string | null;
		updated_at: string;
	} | null;
};
