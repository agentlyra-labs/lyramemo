# Memory Engine

Standalone local SQLite memory, evidence verification and skill proposals. Requires Node.js 22.13 or later. No cloud service or external runtime dependencies.

## Local installation

Clone this repository and run `npm install -g .` from its root. Run `memory-engine` from the project directory with a version 1 JSON request on stdin, for example `{"version":1,"operation":"stats"}`. The engine stores project-local data under `.memory-engine/memory/`.

The package is currently private in npm metadata to prevent accidental publication. Integration and release verification are pending.
