import { randomUUID } from "node:crypto";
import { eligibleText, safeContext } from "./validation.js";

function readSources(db, context) {
  const rows = db.prepare("SELECT id,title,learning,revision,verification FROM memories WHERE status='verified' " +
    "AND json_extract(verification,'$.context')=? AND json_extract(verification,'$.adapter')='coding' ORDER BY created_at,id LIMIT 500").all(context);
  return rows.filter(row => eligibleText(row.title + " " + row.learning)).map(row => ({
    id: row.id, title: row.title, learning: row.learning, revision: row.revision,
    evidenceId: JSON.parse(row.verification).evidenceId,
  }));
}

export function consolidate(db, context) {
  if (!safeContext(context)) throw new Error("Supply a valid compatibility context.");
  const groups = new Map();
  for (const row of readSources(db, context)) {
    const key = row.learning.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()]
    .filter(group => new Set(group.map(row => row.evidenceId)).size >= 2)
    .map(group => ({ title: group[0].title, learning: group[0].learning,
      sources: group.map(({ id, revision, evidenceId }) => ({ id, revision, evidenceId })) }));
}

function present(row) {
  return row ? { id: row.id, context: row.context, title: row.title, markdown: row.markdown,
    sources: JSON.parse(row.sources), status: row.status, createdAt: row.created_at,
    decidedAt: row.decided_at, receipt: row.receipt ? JSON.parse(row.receipt) : null } : null;
}

export function proposalActions(db, transaction) {
  const get = id => present(db.prepare("SELECT * FROM skill_proposals WHERE id=?").get(id));
  const now = () => new Date().toISOString();
  return {
    consolidate: context => consolidate(db, context),
    propose(context, memoryId) {
      return transaction(() => {
        const group = consolidate(db, context).find(item => item.sources.some(source => source.id === memoryId));
        if (!group) throw new Error("Choose a verified correction corroborated by a different test reference.");
        const sources = JSON.stringify(group.sources);
        const prior = db.prepare("SELECT * FROM skill_proposals WHERE context=? AND sources=? AND status IN ('pending','approved')").get(context, sources);
        if (prior) return present(prior);
        if (db.prepare("SELECT count(*) AS count FROM skill_proposals").get().count >= 500) {
          throw new Error("Skill proposal store reached its limit.");
        }
        const id = randomUUID();
        const markdown = "# " + group.title.replace(/[\r\n]+/g, " ") + "\n\n## When to use\n\nCompatibility context: `" +
          context + "`. Confirm it still applies.\n\n## Suggested practice\n\n" + group.learning + "\n";
        db.prepare("INSERT INTO skill_proposals (id,context,title,markdown,sources,created_at) VALUES (?,?,?,?,?,?)")
          .run(id, context, group.title, markdown, sources, now());
        return get(id);
      });
    },
    approvedSkills(context) {
      if (!safeContext(context)) return [];
      const sources = readSources(db, context);
      return db.prepare("SELECT * FROM skill_proposals WHERE context=? AND status='approved' ORDER BY decided_at DESC,id LIMIT 100").all(context)
        .map(present).filter(p => p.receipt && p.sources.every(s => sources.some(r => r.id === s.id && r.revision === s.revision && r.evidenceId === s.evidenceId)));
    },
    proposal: get,
    proposals: () => db.prepare("SELECT * FROM skill_proposals ORDER BY created_at DESC,id LIMIT 100").all().map(present),
    decideProposal(id, decision, evidence) {
      if (!["approved", "rejected", "withdrawn"].includes(decision)) throw new Error("Invalid skill proposal decision.");
      return transaction(() => {
        const proposal = get(id);
        if (!proposal) throw new Error("Skill proposal was not found.");
        const expected = decision === "withdrawn" ? "approved" : "pending";
        if (proposal.status !== expected) throw new Error("This skill proposal is " + proposal.status + ".");
        let receipt = proposal.receipt;
        if (decision === "approved") {
          const sources = readSources(db, proposal.context);
          if (proposal.sources.some(source => !sources.some(row => row.id === source.id && row.revision === source.revision))) {
            throw new Error("A source memory changed. Generate a fresh proposal.");
          }
          if (evidence?.result !== "passed" || evidence.reviewed !== true || evidence.context !== proposal.context ||
              typeof evidence.evidenceId !== "string" || !/^test:[A-Za-z0-9][A-Za-z0-9_.:-]{0,110}$/.test(evidence.evidenceId) ||
              proposal.sources.some(source => source.evidenceId === evidence.evidenceId)) {
            throw new Error("Approval requires a separate passing regression test and explicit review for this context.");
          }
          receipt = { evidenceId: evidence.evidenceId, context: evidence.context, result: "passed", reviewed: true };
        }
        db.prepare("UPDATE skill_proposals SET status=?, decided_at=?, receipt=? WHERE id=?")
          .run(decision, now(), receipt ? JSON.stringify(receipt) : null, id);
        return get(id);
      });
    },
  };
}
