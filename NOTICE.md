# Notices

## Third-party content

`skills/nvidia-app/` is adapted from the `nvidia-app` skill (version 1.1.8) in
[NVIDIA/skills](https://github.com/NVIDIA/skills/tree/main/skills/nvidia-app),
Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. That skill is licensed
under the Creative Commons Attribution 4.0 International License
(CC BY 4.0). The full license text is included at
[`skills/nvidia-app/LICENSE-CC-BY-4.0`](skills/nvidia-app/LICENSE-CC-BY-4.0).
The upstream copy was retrieved on 2026-12-20.

Changes made for DeepSeek Harness:

- Tool identifiers were namespaced to the DSH MCP tool names
  `mcp__nvidia-app-mcp__nvapp_*` throughout the skill and its references.
- `skills/nvidia-app/SKILL.md`: prerequisites, instructions, connection,
  decision rules, examples, troubleshooting, and references were revised for a
  plugin that registers the connection itself. The adapted skill forbids
  self-registration, direct HTTP/stdio calls, and edits to DSH configuration.
  Upstream guidance about obtaining authentication tokens was removed because
  this plugin's loopback HTTP transport does not use them.
- `skills/nvidia-app/references/connection.md`: rewritten to describe this
  plugin's endpoint discovery, loopback validation, reconnects, HTTP-only
  limitation, and DSH troubleshooting. The protocol lifecycle and readiness
  details from the source are retained.
- `skills/nvidia-app/references/general-tools.md`: discovery wording now
  refers to checking DSH's live tool catalog instead of calling `tools/list`
  directly; tool identifiers were namespaced.
- `skills/nvidia-app/references/mcp-tool-contract.md`,
  `skills/nvidia-app/references/overlay-capture.md`, and
  `skills/nvidia-app/references/overlay-state.md`: tool identifiers were
  namespaced; the contracts and safety rules are unchanged.
- NVIDIA's CC BY 4.0 license text was added alongside the adapted files.

This project is an unofficial community plugin. It is not affiliated with,
sponsored by, or endorsed by NVIDIA Corporation. NVIDIA, NVIDIA App, and
related names are trademarks or registered trademarks of NVIDIA Corporation.

The plugin code outside `skills/nvidia-app/` is released under the MIT License
in [`LICENSE`](LICENSE).
