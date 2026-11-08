# @werkerai/connections

How Werker reaches external services. The only package that uses
`@earendil-works/pi-ai`.

- `models_for(connection)`: a pi-ai model collection whose provider
  key comes from the connection, with pi-ai's own environment lookup
  switched off.
- `bind_capabilities` and `create_tool_registry`: see
  [Connections, capabilities and tools](../../docs/capabilities.md).

Secret references of the form `env:NAME` are a development shortcut
for stored, encrypted secrets.
