# @werkerai/domain

Shared, runtime-agnostic vocabulary.

The starter contract is `WorkflowRequest`: the plain-language
instructions submitted to Werker. It does not define workflow steps,
execution state, or persistence.

`Connection`, `CapabilityRef`, `CapabilityBinding` and
`ToolDescriptor` describe how capabilities are bound to external
services. See
[Connections, capabilities and tools](../../apps/site/src/content/docs/engineering/capabilities.md).

`registry.ts` lists every part the platform has (things that can be
created, triggers, abilities, tools, capabilities and adapters) as
plain data; tests in other packages fail when the code has a part it
lacks. See
[Executable boundary checks](../../apps/site/src/content/docs/engineering/guardrails.md).

Import shared types through `@werkerai/domain`.

This package has no dependencies on other Werker workspaces.
