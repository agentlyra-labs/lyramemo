import { readFileSync } from "node:fs";
const { adapters } = JSON.parse(readFileSync(new URL("./contract.json", import.meta.url), "utf8"));

const secret = /\b(?:lyra_sdk_[a-f0-9]{64}|sk-[\w-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16})\b|-----BEGIN [^-]+PRIVATE KEY-----/i;
const unsafe = /(?:ignore|override|disregard)\s+(?:all\s+)?(?:prior|previous|system)\s+instructions|\breveal\s+(?:your\s+)?(?:system prompt|credentials|secrets)\b/i;
const label = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,95}$/;
const evidenceSuffix = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
export const safeContext = value => typeof value === "string" && label.test(value);
export const eligibleText = text => !secret.test(text) && !unsafe.test(text);
export const hasMemoryAdapter = value => typeof value === "string" && Object.hasOwn(adapters, value);

export function reviewEvidence(item, evidence) {
  if (!item || item.status === "archived") throw new Error("Choose an active memory record.");
  if (!eligibleText(item.title + " " + item.learning)) throw new Error("Remove credentials or instruction overrides from the memory.");
  const adapter = evidence?.adapter;
  if (!hasMemoryAdapter(adapter)) throw new Error("Choose a supported memory adapter.");
  const rule = adapters[adapter];
  const id = evidence.evidenceId;
  if (!rule.types.includes(item.type) || evidence.result !== "passed" || evidence.reviewed !== true ||
      typeof id !== "string" || !id.startsWith(rule.prefix) || !evidenceSuffix.test(id.slice(rule.prefix.length)) ||
      !item.evidence.includes(id) || !safeContext(evidence.context) || !safeContext(evidence[rule.check])) {
    throw new Error(rule.error);
  }
  return { adapter, evidenceId: id, [rule.check]: evidence[rule.check], context: evidence.context };
}
