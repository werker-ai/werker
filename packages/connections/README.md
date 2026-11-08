# @werkerai/connections

How Werker reaches external services. The only package that uses
`@earendil-works/pi-ai`.

- `models_for({ adapter, key })`: a pi-ai model collection using a
  connection's decrypted key, with pi-ai's own environment lookup
  switched off.
- `bind_capabilities` and `create_tool_registry`: see
  [Connections, capabilities and tools](../../docs/capabilities.md).

- `seal_secret` and `open_secret`: AES-256-GCM under the install's
  master key (`WERKER_SECRET_KEY`), bound to the tenant and secret ID
  so a sealed value cannot be moved to another tenant.
