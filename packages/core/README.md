# @werkerai/core

Application use cases composed from domain contracts and rules.

Currently exports `prepare_workflow_request`. It trims the submitted
instructions and rejects an empty request using the rules package. It
does not generate workflow steps or launch agents.

`create_tool_registry` holds everything a program can call.
`bind_capabilities` turns operator bindings into tools through
capability implementations. See
[Connections, capabilities and tools](../../docs/capabilities.md).

Import through `@werkerai/core`. The web app declares this package as
its application-layer dependency. No workflow route is connected yet.
