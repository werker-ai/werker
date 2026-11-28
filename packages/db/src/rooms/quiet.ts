import { factory_quiet_reply } from '@werkerai/domain';

/** What a member reading a message that does not address it is told. */
export const listening_prompt = `The latest message in the room is addressed to other members, not to you. You are only reading it, so that you know what is going on. Do not answer it, and do not answer any earlier message again. To stay quiet, call finish_step with status done and the summary ${factory_quiet_reply}, nothing else. The one exception: reply if the message is about something that is squarely your responsibility and none of the members it addresses can cover it.`;

// Longest report still read as the quiet marker with padding around it.
const quiet_length = 60;

/**
 * Whether a listening member's report means it stays quiet. Models pad
 * the marker ("quiet: nothing to add", "Exactly (quiet)"), so a short
 * report that names it counts, as does any that starts with it
 * ("Quiet — the latest messages are ...").
 */
export const is_quiet = (report: string) =>
	/^\W*(exactly\W*)?\(?quiet\b/i.test(report) ||
	(report.trim().length <= quiet_length && /\bquiet\b/i.test(report));
