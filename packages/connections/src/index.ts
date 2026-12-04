export {
	check_connection,
	validate_connection_setup,
} from './managed.ts';

export {
	service_request,
	type ServiceTransport,
} from './transport.ts';

export { mcp_call_tool, mcp_list_tools } from './mcp.ts';

export {
	convert_github_app_manifest,
	github_app_manifest,
	with_installation_token,
} from './github-app.ts';

export {
	bind_capabilities,
	type BoundCapability,
	type CapabilityImplementation,
	type MeteredHandler,
	type ResolveSecret,
} from './capabilities/bindings.ts';

export {
	classify_implementations,
	json_object,
	metered_classifier,
	type ClassifyUsage,
} from './capabilities/classify.ts';

export {
	dictation_adapter,
	dictation_models,
	mint_dictation_grant,
	parse_dictation_answer,
} from './dictation.ts';

export {
	email_password_context,
	send_email,
	type EmailProblem,
	type EmailServer,
} from './email/smtp.ts';

export {
	adapter_chat_models,
	adapter_checks_key,
	adapter_classifier_models,
	adapter_classifiers,
	adapter_lists_models,
	adapter_offers_model,
	adapter_origin,
	check_model_key,
	default_classifier_model,
	fetch_available_models,
	model_adapters,
	model_takes_images,
	models_for,
	type ModelConnection,
	type ModelType,
} from './models.ts';

export { docker_gvisor } from './sandbox/docker-gvisor/adapter.ts';

export {
	sandbox_adapters,
	sandbox_key_context,
} from './sandbox/adapters.ts';

export {
	advance_project,
	changed_project_files,
	list_project_files,
	merge_project_versions,
	pack_project,
	read_project_file,
	remove_project,
	save_project_version,
	type ChangedFile,
	type ProjectLocation,
	type SavedVersion,
} from './projects/store.ts';

export {
	read_sandbox_file,
	write_sandbox_file,
} from './sandbox/transfer.ts';

export type {
	Sandbox,
	SandboxAdapter,
	SandboxChange,
	SandboxGrant,
	SandboxHost,
	SandboxSettings,
	ShellResult,
} from './sandbox/types.ts';

export {
	scripted_models,
	type ScriptedAnswer,
} from './scripted-models.ts';

export {
	open_secret,
	parse_seal_public_key,
	seal_public_key,
	seal_secret_for_master_key,
} from './secrets/sealed-box.ts';

export {
	parse_master_key,
	seal_secret,
	secret_context,
} from './secrets/secrets.ts';

export {
	create_tool_registry,
	type Tool,
	type ToolHandler,
	type ToolRegistry,
} from './capabilities/tool-registry.ts';
