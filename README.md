<p align="center">
  <img src="assets/lyramemo-banner.png" alt="LyraMemo banner: copper lyramemo wordmark with a layered memory-stack logo on a charcoal background. Agent memory engine. Persistent memory for smarter agents." width="900">
</p>

# LyraMemo

**Persistent memory for smarter agents.**

LyraMemo is a standalone, project-local agent memory engine for capturing learnings, verifying evidence and turning corroborated corrections into reusable, reviewed skill proposals. It is the memory component used by [LyraCtx](https://github.com/agentlyra-labs/lyractx).

## Why LyraMemo?

Agent observations are not automatically trusted instructions. LyraMemo separates recording, verification, retrieval and skill approval so consumers can reuse evidence-backed knowledge rather than blindly replaying previous agent output.

## Architecture

```text
Agent / LyraCtx
      |
      +-- JavaScript API or versioned JSON CLI
      |
      +-- Local memory store (SQLite)
          |-- Candidate memories
          |-- Evidence verification
          |-- Context-aware retrieval
          +-- Consolidation -> skill proposal -> explicit approval
```

- Project-local storage under `.lyramemo/memory/`.
- SQLite search with FTS5 or keyword mode.
- No cloud service or external runtime dependencies.
- Node.js 22.13 or later.

## Installation

```bash
git clone https://github.com/agentlyra-labs/lyramemo.git
cd lyramemo
npm install -g .
```

Version 0.1.0 is currently marked private in npm metadata to prevent accidental publication. Install from a checkout or pinned Git archive; registry installation is not yet supported.

## Quick start

Run from your project directory:

```bash
echo '{"version":1,"operation":"stats"}' | lyramemo
echo '{"version":1,"operation":"list","params":{"limit":10}}' | lyramemo
echo '{"version":1,"operation":"search","params":{"query":"authentication","limit":5}}' | lyramemo
```

The CLI accepts one version 1 JSON request on stdin per invocation. Stdout is reserved for the protocol response.

## Memory model

| Type | Intended use |
| --- | --- |
| Episodic | Observations from past work |
| Semantic | Facts and domain knowledge |
| Procedural | Repeatable practices |
| Corrective | Corrections and lessons from failures |

Records contain an ID, title, learning, evidence references, project scope, status, revision and timestamps.

Memory statuses are candidate, verified and archived. Recording a memory does not verify it.

## Verification and retrieval

The coding adapter verifies corrective memories using a linked passing test, compatibility context and explicit review. The practice adapter supports corrective and procedural memories using a linked passing exercise, compatibility context and explicit review.

Evidence receipts are supplied by the caller; the memory engine is not itself a test runner. Use `retrieve(query, context, adapter)` for context-aware reuse rather than treating every search result as approved guidance.

## Skill lifecycle

1. Record a correction.
2. Verify it with passing evidence and explicit review.
3. Consolidate matching verified coding corrections within the same compatibility context.
4. Require at least two distinct evidence references for a skill proposal.
5. Generate a pending Markdown proposal.
6. Approve using a separate passing regression-test reference and explicit review.
7. Retrieve approved skills for the matching context.

Proposals can be pending, approved, rejected or withdrawn. Approved skill retrieval checks source revisions and evidence references; stale source records invalidate eligibility. This is evidence-gated skill reuse, not automatic model training.

## JavaScript / TypeScript API

The package exports `openLocalMemoryStore` and TypeScript declarations.

```js
import { openLocalMemoryStore } from "lyramemo";

const store = await openLocalMemoryStore(process.cwd());
try {
  const memory = store.record({
    type: "corrective",
    title: "Validate authentication input",
    learning: "Validate required fields before invoking the authentication service."
  });
  console.log(memory.id, memory.status);
  console.log(store.stats());
} finally {
  store.close();
}
```

Use this example in a Node project where the local package is installed as a dependency (for example, `npm install /absolute/path/to/lyramemo`).

| API | Purpose |
| --- | --- |
| record, get, list, search | Capture and inspect memories |
| verify, retrieve | Verify evidence and retrieve compatible knowledge |
| archive, forget | Manage memory lifecycle |
| stats | Inspect schema, search mode and status counts |
| consolidate, propose | Identify corroborated learnings and generate proposals |
| proposal, proposals | Inspect skill proposals |
| decideProposal, approvedSkills | Review and retrieve approved skills |
| close | Close the store |

See [standalone.d.ts](standalone.d.ts) for exact signatures and [contract.json](contract.json) for schema, adapters and limits.

## CLI protocol reference

The request shape is `{"version":1,"operation":"stats","params":{}}`.

Supported operations:

- qualify, assessments, record, get, list, search
- retrieve, verify, archive, stats
- consolidate, propose, approvedSkills
- proposal, proposals, decideProposal

See [bridge.js](bridge.js) for accepted parameters. The JavaScript API also exposes forget; it is not listed as a CLI bridge operation.

## Integration

[LyraCtx](https://github.com/agentlyra-labs/lyractx) uses the standalone memory engine to capture learnings and include approved skills in context packs. Memory adds context and should be accounted for as overhead rather than assumed token savings.

Other agent runtimes can integrate through the JavaScript API or the JSON bridge. Direct Python SDK and standalone MCP server support are not advertised by this package.

## Configuration and limits

The local store accepts a project root and optional namespace and forceKeyword settings. The contract defines limits including 5,000 records, 100 results, 16 evidence references and 4,000 characters per learning. Consult the source contract for current limits.

## Development

```bash
npm test
```

Review [local-store.js](local-store.js), [validation.js](validation.js), [proposals.js](proposals.js) and [bridge.js](bridge.js) before changing persistence, verification or approval behavior.

## Limitations

- Local project storage, not a hosted or shared organization-wide memory service.
- Evidence verification depends on truthful caller-supplied receipts and review.
- Skill consolidation uses matching normalized learnings, not an LLM-based synthesis process.
- No benchmark or token-saving claims are made here.

## License

MIT — see [LICENSE](LICENSE).
