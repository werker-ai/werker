# @werker/rules

Deterministic decisions over domain values.

Currently owns `has_workflow_instructions`, which checks whether a
workflow request contains non-blank instructions.

Import through `@werker/rules`. Its only workspace dependency is
`@werker/domain`; application orchestration belongs in core.

There are no model calls, storage operations, or execution policies.
