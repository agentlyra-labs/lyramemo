import { proposalActions } from "./proposals.js";
import { reviewEvidence, eligibleText, hasMemoryAdapter, safeContext } from "./validation.js";
import { randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const spec = JSON.parse(await readFile(new URL("./contract.json", import.meta.url), "utf8"));
const { limits } = spec;
const safeRef = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const time = () => new Date().toISOString();
const queryTokens = value => value.toLowerCase().match(/[\p{L}\p{N}_]+/gu)?.slice(0, 12) ?? [];

function text(value, max, name) {
  if (typeof value !== "string" || !value.trim() || [...value.trim()].length > max || value.includes("\0")) {
    throw new Error(name + " must contain 1–" + max + " characters.");
  }
  return value.trim();
}

function record(value) {
  if (!spec.types.includes(value?.type)) throw new Error("Choose episodic, semantic, procedural, or corrective memory.");
  const evidence = value.evidence ?? [];
  if (!Array.isArray(evidence) || evidence.length > limits.evidence ||
      evidence.some(item => typeof item !== "string" || item.length > limits.id || !safeRef.test(item))) {
    throw new Error("Use up to 16 evidence IDs, such as run:abc123.");
  }
  return {
    type: value.type, title: text(value.title, limits.title, "Title"),
    learning: text(value.learning, limits.learning, "Learning"), evidence: [...new Set(evidence)],
  };
}

export function extractExecutionCandidates(values) {
  if (!Array.isArray(values) || values.length > 8) throw new Error("Supply up to eight execution observations.");
  const candidates = new Map();
  for (const value of values) {
    try {
      const { type, title, learning } = record({ type: value?.type, title: value?.title, learning: value?.learning });
      if (eligibleText(title + " " + learning)) {
        candidates.set(JSON.stringify([type, title, learning]), { type, title, learning });
      }
    } catch {
      // A malformed observation cannot prevent review of the others.
    }
  }
  return [...candidates.values()];
}

function present(row) {
  return row ? { id: row.id, type: row.type, title: row.title, learning: row.learning,
    evidence: JSON.parse(row.evidence), scope: row.scope, status: row.status, revision: row.revision,
    createdAt: row.created_at, updatedAt: row.updated_at, ...(row.verification ? { verification: JSON.parse(row.verification) } : {}) } : null;
}

function bounded(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > limits.results) throw new Error("Limit must be between 1 and 100.");
  return limit;
}

async function directory(root, namespace) {
  let path = resolve(root);
  for (const part of [namespace, "memory"]) {
    path = join(path, part);
    await mkdir(path, { mode: 0o700 }).catch(error => { if (error.code !== "EEXIST") throw error; });
    if (!(await lstat(path)).isDirectory()) throw new Error("Memory folders must be regular directories.");
  }
  await chmod(path, 0o700);
  await writeFile(join(path, ".gitignore"), "*\n", { flag: "wx", mode: 0o600 })
    .catch(error => { if (error.code !== "EEXIST") throw error; });
  return path;
}

export async function openLocalMemoryStore(root = process.cwd(), { forceKeyword = false, namespace = ".memory-engine", extension } = {}) {
  if (!/^\.[A-Za-z0-9][A-Za-z0-9_-]*$/.test(namespace)) throw new Error("Invalid memory namespace.");
  const dir = await directory(root, namespace);
  const file = join(dir, "memory.db");
  await writeFile(file, "", { flag: "wx", mode: 0o600 })
    .catch(error => { if (error.code !== "EEXIST") throw error; });
  if (!(await lstat(file)).isFile()) throw new Error("The memory database must be a regular file.");
  await chmod(file, 0o600);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(file);
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  let fts = false;
  try {
    db.exec("PRAGMA busy_timeout = 3000");
    transaction(() => {
      const { user_version: version } = db.prepare("PRAGMA user_version").get();
      const { application_id: app } = db.prepare("PRAGMA application_id").get();
      if (version > spec.version) throw new Error("Update the memory engine before opening this newer memory database.");
      if ((app !== 0 && app !== spec.applicationId) || (version !== 0 && app !== spec.applicationId) ||
          (version === 0 && db.prepare("SELECT 1 FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' LIMIT 1").get())) {
        throw new Error("The file is not a compatible memory database.");
      }
      if (version === 0) db.exec(spec.migration + "PRAGMA application_id = " + spec.applicationId);
      if (version < 2) db.exec(spec.migration2);
      if (version < 3) db.exec(spec.migration3);
      if (version < 4) db.exec("PRAGMA user_version = 4");
    });
    db.exec("PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON");
    if (!forceKeyword) {
      try {
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(id UNINDEXED, title, learning)");
        fts = true;
      } catch (error) {
        if (!/no such module: fts5/i.test(error.message)) throw error;
      }
    }
  } catch (error) { db.close(); throw error; }

  const get = id => present(db.prepare("SELECT * FROM memories WHERE id = ?").get(id));
  const dirty = () => db.exec("UPDATE memory_index_state SET revision = revision + 1 WHERE id = 1");
  const erase = (id, revision) => {
    db.prepare("INSERT INTO memory_tombstones VALUES (?,?,?) ON CONFLICT(id) DO NOTHING").run(id, revision, time());
    if (fts) db.prepare("DELETE FROM memory_fts WHERE id=?").run(id);
    db.prepare("DELETE FROM skill_proposals WHERE EXISTS (SELECT 1 FROM json_each(sources) WHERE json_extract(value, '$.id')=?)").run(id);
    db.prepare("DELETE FROM memories WHERE id=?").run(id);
    dirty();
  };
  let extensions;
  try {
    extensions = extension?.({ db, transaction, get, erase, dirty, record, eligibleText, limits, time }) ?? {};
  } catch (error) { db.close(); throw error; }
  function insertMemory(item) {
    if (db.prepare("SELECT count(*) AS count FROM memories").get().count >= limits.records) {
      throw new Error("Memory is full. Forget a record before adding one.");
    }
    const id = randomUUID();
    const now = time();
    db.prepare("INSERT INTO memories (id,type,title,learning,evidence,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
      .run(id, item.type, item.title, item.learning, JSON.stringify(item.evidence), now, now);
    dirty();
    return get(id);
  }

  return {
    ...extensions,
    ...proposalActions(db, transaction),
    file,
    close: () => db.close(),
    get,
    list(limit = 20) {
      return db.prepare("SELECT * FROM memories ORDER BY updated_at DESC, id LIMIT ?").all(bounded(limit)).map(present);
    },
    record(value) {
      const item = record(value);
      return transaction(() => insertMemory(item));
    },
    recordExecution(runId, value) {
      if (typeof runId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(runId)) {
        throw new Error("Supply a local execution identifier.");
      }
      const extra = value?.evidence ?? [];
      if (!Array.isArray(extra)) throw new Error("Evidence must be an array.");
      const reference = "run:" + runId.toLowerCase();
      const item = record({ ...value, evidence: [...new Set([reference, ...extra])] });
      if (!eligibleText(item.title + " " + item.learning)) {
        throw new Error("Remove credentials or instruction overrides from the learning.");
      }
      return transaction(() => {
        const existing = db.prepare(
          "SELECT id FROM memories WHERE type = ? AND title = ? AND learning = ? AND status != 'archived' " +
          "AND EXISTS (SELECT 1 FROM json_each(memories.evidence) WHERE value = ?) ORDER BY created_at, id LIMIT 1",
        ).get(item.type, item.title, item.learning, reference);
        return existing ? { ...get(existing.id), reused: true } : insertMemory(item);
      });
    },
    search(query, limit = 20) {
      bounded(limit);
      const tokens = queryTokens(text(query, 240, "Query"));
      if (!tokens.length) return [];
      if (!fts) {
        const terms = tokens.map(() => "instr(lower(title || ' ' || learning), ?) > 0").join(" AND ");
        return db.prepare("SELECT * FROM memories WHERE status != 'archived' AND " + terms + " ORDER BY updated_at DESC, id LIMIT ?")
          .all(...tokens, limit).map(present);
      }
      return transaction(() => {
        const state = db.prepare("SELECT revision, indexed_revision FROM memory_index_state WHERE id=1").get();
        if (state.revision !== state.indexed_revision) {
          db.exec("DELETE FROM memory_fts; INSERT INTO memory_fts SELECT id,title,learning FROM memories;" +
            "UPDATE memory_index_state SET indexed_revision=revision WHERE id=1");
        }
        const expression = tokens.map(token => '"' + token + '"').join(" AND ");
        return db.prepare("SELECT memories.* FROM memory_fts JOIN memories ON memories.id = memory_fts.id " +
          "WHERE memory_fts MATCH ? AND memories.status != 'archived' ORDER BY bm25(memory_fts), memories.id LIMIT ?").all(expression, limit).map(present);
      });
    },
    verify(id, evidence) {
      return transaction(() => {
        const receipt = reviewEvidence(get(id), evidence);
        db.prepare("UPDATE memories SET status='verified', verification=?, revision=revision+1, updated_at=? WHERE id=?")
          .run(JSON.stringify(receipt), time(), id);
        return get(id);
      });
    },
    retrieve(query, context, adapter = "coding") {
      if (!safeContext(context) || !hasMemoryAdapter(adapter)) return [];
      const tokens = new Set(queryTokens(query).filter(token => token.length >= 4));
      if (!tokens.size) return [];
      const result = [];
      let remaining = 2400;
      const rows = db.prepare("SELECT * FROM memories WHERE status='verified' AND json_extract(verification, '$.context') = ? AND json_extract(verification, '$.adapter') = ? ORDER BY updated_at DESC, id LIMIT 100").all(context, adapter);
      for (const row of rows) {
        const item = present(row);
        const body = item.title + " " + item.learning;
        if (!eligibleText(body) || !queryTokens(body).some(token => tokens.has(token)) || body.length > remaining) continue;
        result.push(item);
        remaining -= body.length;
        if (result.length === 4) break;
      }
      return result;
    },
    archive(id) {
      return transaction(() => {
        const item = get(id);
        if (!item || item.status === "archived") return item;
        db.prepare("UPDATE memories SET status = 'archived', revision = revision + 1, updated_at = ? WHERE id = ?")
          .run(time(), id);
        return get(id);
      });
    },
    stats() {
      const counts = Object.fromEntries(spec.statuses.map(status => [status, 0]));
      for (const row of db.prepare("SELECT status, count(*) AS count FROM memories GROUP BY status").all()) counts[row.status] = row.count;
      return { schemaVersion: spec.version, search: fts ? "fts5" : "keyword", ...counts };
    },
    forget(id) {
      return transaction(() => {
        const item = get(id);
        if (!item) return false;
        erase(id, item.revision + 1);
        return true;
      });
    },
  };
}
