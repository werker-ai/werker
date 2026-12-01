# @werkerai/cli

Start and manage [Werker](https://werker.cloud) agents, workflows and
factories from a terminal, or from your own agent.

```sh
werker login --url https://app.werker.cloud < key.txt
werker guide      # how an agent should use it
werker context    # what your workspace has
werker run --file request.md --model <id>
werker runs follow <run>
```

Make a key in Werker, in Settings → API keys. The command never asks
for anything: everything comes from flags, files and stdin. `--json`
prints JSON.

Instead of `werker login`, set `WERKER_URL` and `WERKER_API_KEY`. A
saved key is only sent to the address it was saved for, and only over
HTTPS (or to this machine).

| Exit code | Meaning                              |
| --------- | ------------------------------------ |
| 0         | Done                                 |
| 1         | It failed, or the run did            |
| 2         | The command was used wrongly         |
| 3         | The run is waiting for an answer     |
| 4         | The key is missing, or may not do it |
| 5         | Still going when the time ran out    |
