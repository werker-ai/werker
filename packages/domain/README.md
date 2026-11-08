# @werkerai/domain

Shared, runtime-agnostic vocabulary.

The starter contract is `WorkflowRequest`: the plain-language
instructions submitted to Werker. It does not define workflow steps,
execution state, or persistence.

`Connection`, `CapabilityRef`, `CapabilityBinding` and
`ToolDescriptor` describe how capabilities are bound to external
services. See
[Connections, capabilities and tools](../../docs/capabilities.md).

Import shared types through `@werkerai/domain`.

This package has no dependencies on other Werker workspaces.
