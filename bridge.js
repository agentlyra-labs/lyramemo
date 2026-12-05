import { extractExecutionCandidates, openLocalMemoryStore } from "./local-store.js";

// One request per invocation; stdout is reserved for the versioned response.
const operations = new Map([
  ["record", ["value"]], ["recordExecution", ["runId", "value"]], ["get", ["id"]], ["list", ["limit"]],
  ["search", ["query", "limit"]], ["retrieve", ["query", "context", "adapter"]],
  ["verify", ["id", "evidence"]], ["archive", ["id"]], ["stats", []],
  ["consolidate", ["context"]], ["propose", ["context", "memoryId"]],
  ["approvedSkills", ["context"]], ["proposal", ["id"]], ["proposals", []], ["decideProposal", ["id", "decision", "evidence"]]
]);
export async function dispatchMemoryRequest(request, root = process.cwd()) {
  if (request?.version !== 1) throw new Error("Unsupported memory protocol or operation.");
  const params = request.params ?? {};
  if (typeof params !== "object" || Array.isArray(params)) throw new Error("Invalid parameters.");
  if (request.operation === "extractExecutionCandidates") return extractExecutionCandidates(params.observations);
  if (!operations.has(request.operation)) throw new Error("Unsupported memory protocol or operation.");
  const store = await openLocalMemoryStore(root);
  try { return store[request.operation](...operations.get(request.operation).map(key => params[key])); }
  finally { store.close(); }
}
