import type {
	ConversationId,
	EntryRecord,
	Extension,
	Harness,
	ModelRef,
	ToolRegistration,
} from '@earendil-works/pi-durable';
import type {
	BatchItem,
	CreationBrief,
	CreationOutcome,
	CreationQuestion,
	FactoryStarterContent,
	GeneratedWorkflow,
	JsonValue,
	NeedState,
	PlanNeed,
	PlanReport,
	RunEventData,
	SavedOffer,
	Shaping,
	StarterProposal,
	StepAccount,
	StepOutput,
	StepStatus,
	WorkBrief,
	WorkflowInput,
	WorkflowStep,
} from '@werkerai/domain';
import type {
	LookupSource,
	OfferedImage,
	PickedFacts,
} from '@werkerai/rules';

/** An image as a model is shown it (pi-ai's `ImageContent`). */
export type ImagePart = {
	type: 'image';
	data: string;
	mimeType: string;
};

/**
 * What creation is told about the files sent with the request: a note
 * to add to its prompt, and the images its model can see.
 */
export type CreationAttachments = {
	note: string;
	images: readonly ImagePart[];
};

/**
 * Either the steps to run, or a description to generate them from.
 * `resume` continues a run that stopped for input, from the step that
 * asked; `asked` continues one whose creation stopped for details,
 * with the answers. `segment` counts those resumes, so each gets its
 * own task.
 */
export type WorkflowTaskInput = {
	steps?: readonly WorkflowStep[];
	description?: string;
	asked?: {
		/** It stopped for something not set up, not for details. */
		setup?: boolean;
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	};
	resume?: {
		index: number;
		outputs: readonly StepOutput[];
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	};
	segment?: number;
	/**
	 * Propose a change to a starter or a factory's team
	 * from a request, instead of steps.
	 */
	starter?: boolean;
};

/**
 * The outputs of the steps that finished. `paused` when a step stopped
 * for input: which one, and what it needs. When creation stopped
 * while shaping, before any step exists, `index` is -1 and `questions`
 * holds what it asked, or `brief` the brief to approve.
 */
export type WorkflowResult = {
	outputs: readonly StepOutput[];
	paused?: {
		index: number;
		needs: string;
		questions?: readonly CreationQuestion[];
		/** The brief creation stopped with, for the person to approve. */
		brief?: CreationBrief;
		/** What is being shaped, when creation said. */
		kind?: CreationOutcome | null;
		/** What the work needs that is not set up; nothing was saved. */
		setup?: readonly NeedState[];
		/** Saved work offered to run instead of making something new. */
		offers?: readonly SavedOffer[];
	};
};

/** How a step reported its end with `finish_step`. */
export type StepReport = {
	status: StepStatus;
	/** Markdown. */
	summary: string;
	/** Sandbox paths of files to keep. */
	files: readonly string[];
	/** What it needs from the user, or why it failed. */
	reason: string | null;
	/**
	 * Markdown: the procedure it worked out, worth giving to the next
	 * run of its agent (equipment). Null when it has none to save.
	 */
	procedure: string | null;
	/**
	 * What it checked, assumed and worked around, for the person who
	 * has to trust the result. Null when it gave none.
	 */
	account: StepAccount | null;
};

/** Durable storage for step reports, outside the transcript. */
export type StepReports = {
	/**
	 * Saves a step's report and copies its files out of the sandbox.
	 * Throws a message the model can act on when a file cannot be kept.
	 */
	save(
		position: number,
		name: string,
		report: StepReport,
		/** The saved agent the step ran as, when it has one. */
		agent_id?: string,
	): Promise<void>;
	load(position: number): Promise<StepReport | undefined>;
};

/**
 * Run traces: told which conversation is generation and which is a
 * step, and when one has finished, so its spans can be written then.
 */
export type SpanHooks = {
	conversation(
		id: ConversationId,
		place:
			| { kind: 'generation' }
			| { kind: 'step'; position: number },
	): void;
	/** Never throws: a trace is not worth failing a run over. */
	ended(id: ConversationId): Promise<void>;
};

/**
 * Durable storage for a generated workflow, outside the transcript:
 * `save` keeps the agents and workflow the generator defined, and
 * `load` returns the steps to run, each with its agent.
 */
export type GeneratedWorkflowStore = {
	/** `plan`: what it asked of the platform, and how that stands. */
	save(workflow: GeneratedWorkflow, plan: PlanReport): Promise<void>;
	load(): Promise<WorkflowInput | null>;
	/** The saved plan and the item it belongs to, once generated. */
	plan(): Promise<{
		plan: PlanReport;
		saved: { workflow_id: string } | { agent_id: string };
	} | null>;
	/**
	 * Agents the workspace has saved, by name with the start of their
	 * role, so the generator reuses one instead of defining it again.
	 */
	agents(): Promise<
		readonly { name: string; instructions: string }[]
	>;
};

/** Saved procedures (equipment) by agent. */
export type EquipmentStore = {
	/** The procedure the agent's runs are given, or null. */
	load(agent_id: string): Promise<string | null>;
};

/** What the generator plans against, beside what step agents can do. */
export type Planning = {
	/**
	 * The images the run's sandbox can start from, for the plan to
	 * pick one; empty when the run has no sandbox.
	 */
	images: readonly OfferedImage[];
	/** The viewer's IANA time zone; null when not known. */
	time_zone: string | null;
	/** The workspace's service connections, to name in a need. */
	connections: readonly {
		id: string;
		adapter: string;
		name: string;
		base_url?: string | null | undefined;
		/** The registry service it was made from, when it was made from one. */
		service?: string | null | undefined;
	}[];
	/** Each need with whether this run's setup meets it. */
	readiness(needs: readonly PlanNeed[]): NeedState[];
	/**
	 * What the person picked beside the description: things to use,
	 * what to make, the schedule to save. The planner is told each as
	 * an instruction, and its tools refuse a plan that ignores them.
	 */
	picked?: PickedFacts | undefined;
};

/**
 * What the generator can look at before it plans: Code Mode and the
 * read-only tools of the run's connections. `tools` is empty when the
 * run has nothing to look at; generation then has define_workflow only.
 */
export type Inspection = {
	/** The extensions that hold `tools`. */
	extensions: readonly Extension[];
	/** Code Mode first, then the tools its scripts may call. */
	tools: readonly ToolRegistration[];
};

/**
 * What creation may look up while it shapes the work: the connected
 * services that search the web, read a page or answer over MCP, and
 * the calls to them. Each call is recorded in the audit log.
 */
export type Lookups = {
	sources: readonly LookupSource[];
	/**
	 * Why a request to an HTTP source is not one of its lookups, for
	 * the generator; null when it is.
	 */
	request_problem(
		connection_id: string,
		method: string,
		path: string,
	): string | null;
	/** A search or page-reading request to an HTTP source. */
	request(
		connection_id: string,
		request: { method: string; path: string; body?: unknown },
		signal?: AbortSignal,
	): Promise<JsonValue>;
	/** The tools an MCP source lists. */
	mcp_tools(
		connection_id: string,
		signal?: AbortSignal,
	): Promise<JsonValue>;
	/** A call to one of an MCP source's tools. */
	mcp_call(
		connection_id: string,
		tool: string,
		// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Tool arguments are the MCP server's to define.
		args: Record<string, unknown>,
		signal?: AbortSignal,
	): Promise<JsonValue>;
};

/**
 * How this run's creation plans, from where shaping stands
 * (`runs.shape` and `runs.pause.shaping`): with the person, or at
 * once.
 */
export type Shaped = {
	mode: 'shape' | 'start';
	shaping?: Shaping | undefined;
};

/** A factory turn's room: what to tell the member and how it asks others. */
export type Room = {
	/** The conversation prompt, who the member is and who it can ask. */
	instructions: string;
	ask(
		agent_ids: readonly string[],
		message: string,
		room_subject?: string,
	): Promise<void>;
};

/**
 * A request to change a starter, as its generator reads it: the
 * starter now and what a proposal may use. Text from the person and
 * the starter is untrusted data.
 */
export type StarterChangeContext = {
	/**
	 * A starter, or a factory's team, whose members may each have a
	 * sandbox image.
	 */
	target: 'starter' | 'factory';
	/** The starter's or the factory's name. */
	starter_name: string;
	/** The starter's description, or the factory's brief. */
	starter_description: string;
	/** What the person asked for, as typed. */
	request: string;
	/** The members and room settings now. */
	content: FactoryStarterContent;
	/** IDs of the models a proposed member may be given. */
	offered_models: readonly string[];
	/** Names of the tools a proposed member may be allowed. */
	offered_tools: readonly string[];
	/**
	 * The images a factory member's sandbox can start from; empty for a
	 * starter, or when the instance has no sandboxes.
	 */
	images?: readonly OfferedImage[];
	/** A new factory's team fitted to its brief: nothing to compare against. */
	fitting?: boolean;
};

/**
 * A run that proposes a change to a starter: what the generator works
 * from, and where the proposal is saved. Nothing changes the starter
 * until the person applies the proposal.
 */
export type StarterChangeRun = {
	context(): Promise<StarterChangeContext>;
	/**
	 * Saves the proposal, settled against what the request may use.
	 * Saved once: a second save for the same request changes nothing.
	 */
	save(proposal: StarterProposal): Promise<void>;
	/** What the saved proposal says, in markdown; null until saved. */
	saved(): Promise<string | null>;
	/** Records that no proposal was made, and why. */
	failed(reason: string): void;
};

/**
 * Where creation makes a factory when it decides the work is a
 * team's. The team is fitted to the brief afterwards, by a run of its own.
 */
export type FactoryCreation = {
	/**
	 * Saves the factory with the workspace's starting team and queues the
	 * change that fits the team to `description`; with a starter picked,
	 * saves it with the starter's team and queues nothing.
	 * Done once: a second call for the same run changes nothing.
	 */
	create(input: {
		name: string;
		/** What the team works on. */
		description: string;
		/** What done means and what was assumed, kept apart from it. */
		brief: WorkBrief;
	}): Promise<void>;
	/** The factory this run created; null when it made none. */
	created(): Promise<{ id: string; name: string } | null>;
};

/**
 * Queues the jobs of the for_each step at `position`, one per item the
 * workflow has not run before: how many the batch has, and how many
 * items were skipped as run before.
 */
export type BatchQueue = (
	position: number,
	step: WorkflowStep,
	items: readonly BatchItem[],
) => Promise<{ jobs: number; skipped: number }>;

/** What the worker gives a run's workflow task to work with. */
export type WorkflowDependencies = {
	harness: () => Harness;
	/** An answer's text, with its line breaks. */
	answer_of: (entry: EntryRecord) => string;
	/** `data` says what a workflow event is about, for views. */
	log: (kind: string, text: string, data?: RunEventData) => void;
	store: GeneratedWorkflowStore;
	reports: StepReports;
	equipment: EquipmentStore;
	/** What step agents can do in this run, for the generator. */
	abilities: string;
	/** What the generator plans against: time zone, services, readiness. */
	planning: Planning;
	/** What the generator can look at before it plans. */
	inspection: Inspection;
	room?: Room | undefined;
	/** Where a for_each step's jobs are queued; without it, none can be. */
	batch?: BatchQueue | undefined;
	/**
	 * The model the generator plans with, when the workspace set one other
	 * than the run's own. Steps always run on the run's model.
	 */
	planner?: ModelRef | undefined;
	/**
	 * What creation is told about the files sent with the request;
	 * absent for a run that creates nothing.
	 */
	attachments?: (() => Promise<CreationAttachments>) | undefined;
	/** How creation plans: shaped with the person, or at once. */
	shaped?: Shaped | undefined;
	/** What creation may look up while it shapes; absent when nothing can. */
	lookups?: Lookups | undefined;
	/** Where creation makes a factory; without it, it cannot make one. */
	factories?: FactoryCreation | undefined;
	/** What this run proposes a change to, when it does. */
	starter?: StarterChangeRun | undefined;
	/** Run traces: where each conversation sits, and when it ended. */
	spans?: SpanHooks | undefined;
	/**
	 * What a step's agent is told about the image its sandbox starts
	 * from, read when the step starts; null when the run has no
	 * sandbox or nothing is known about the image.
	 */
	sandbox_note?: (() => Promise<string | null>) | undefined;
	/**
	 * Asks classify@1 a step's decide question; without it, or when it
	 * has no answer, the run goes on as if the step had none.
	 */
	decide?: StepDecider | undefined;
	/**
	 * The saved work to offer before creation makes something new;
	 * without it, or when it finds none, creation goes on as before.
	 */
	saved_offers?: SavedOfferer | undefined;
	/**
	 * The saved agents the generator is shown for a request; without
	 * it, every one `store.agents()` lists.
	 */
	fit_agents?: AgentFitter | undefined;
};

/** Saved agents as the generator is shown them: name and role. */
type SavedRole = { name: string; instructions: string };

/** The saved agents whose roles may fit `request`, in order. */
export type AgentFitter = (
	request: string,
	agents: readonly SavedRole[],
) => Promise<readonly SavedRole[]>;

/** Saved work that already does what `request` asks, best first. */
export type SavedOfferer = (
	request: string,
) => Promise<readonly SavedOffer[]>;

/**
 * classify@1's probability for a decide question's yes; null with why
 * when there is no answer (not bound, failed, timed out, unusable).
 */
export type StepDecider = (
	request: JsonValue,
) => Promise<
	| { probability: number; why: null }
	| { probability: null; why: string }
>;
