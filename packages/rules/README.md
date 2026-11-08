# @werkerai/rules

Deterministic decisions over domain values.

Currently owns `has_workflow_instructions`, which checks whether a
workflow request contains non-blank instructions, and
`unmet_capabilities`, which lists required capabilities that are
missing or available only at another version.

Import through `@werkerai/rules`. Its only workspace dependency is
`@werkerai/domain`; application orchestration belongs in core.

There are no model calls, storage operations, or execution policies.
