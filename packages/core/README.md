# @werker/core

Application use cases composed from domain contracts and rules.

Currently exports `prepare_workflow_request`. It trims the submitted
instructions and rejects an empty request using the rules package. It
does not generate workflow steps or launch agents.

Import through `@werker/core`. The web app declares this package as
its application-layer dependency. No workflow route is connected yet.
