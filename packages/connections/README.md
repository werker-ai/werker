# @werkerai/connections

How Werker reaches external services. The only package that uses
`@earendil-works/pi-ai`.

- `models_for({ adapter, key })`: a pi-ai model collection using a
  connection's decrypted key, with pi-ai's own environment lookup
  switched off.
- `bind_capabilities` and `create_tool_registry`: see
  [Connections, capabilities and tools](../../apps/site/src/content/docs/engineering/capabilities.md).
- `check_connection`, `service_request`, `mcp_list_tools` and
  `mcp_call_tool`: connection checks and authenticated service calls.
  [Integration onboarding](../../apps/site/src/content/docs/engineering/integrations.md)
  describes the management flow, Git gateway and current limitations.

- `seal_secret` and `open_secret`: AES-256-GCM under the install's
  master key (`WERKER_SECRET_KEY`), bound to the workspace and secret
  ID so a sealed value cannot be moved to another workspace.
