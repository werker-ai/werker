# @werkerai/scripts

Runs a script a model wrote, in a process of its own.

- `run_script`: starts the process, answers the functions the script
  calls, and stops it at its deadline. The caller does what a function
  does, so it checks permissions there.
- `script_declaration`: an operation as the TypeScript a script's
  author reads.

How it is locked down, and what that does not cover, is in
[API, CLI and MCP](../../apps/site/src/content/docs/engineering/api-and-cli.md#scripts).
