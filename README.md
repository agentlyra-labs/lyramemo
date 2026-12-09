# LyraMemo

Standalone local SQLite memory, evidence verification and skill proposals for AI coding agents. It is the memory component used by [LyraCtx](https://github.com/agentlyra-labs/lyractx). Requires Node.js 22.13 or later. No cloud service or external runtime dependencies.

## Local installation

Clone this repository and run `npm install -g .` from its root. Run `lyramemo` from the project directory with a version 1 JSON request on stdin, for example:

```bash
echo '{"version":1,"operation":"stats"}' | lyramemo
```

LyraMemo stores project-local data under `.lyramemo/memory/`. Run the tests with `npm test`.

## Release status

The package is private in npm metadata (`"private": true`) to prevent accidental publication. It has not been published to npm. Install it from a checkout or from a pinned Git archive.

## License

MIT, see [LICENSE](LICENSE).
