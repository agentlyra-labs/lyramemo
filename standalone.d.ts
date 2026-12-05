export type MemoryType = "episodic" | "semantic" | "procedural" | "corrective";
export type MemoryStatus = "candidate" | "verified" | "archived";
export interface MemoryInput { type: MemoryType; title: string; learning: string; evidence?: string[] }
export type MemoryAdapter = "coding" | "practice";
export type VerificationReceipt = { evidenceId: string; context: string } & (
  { adapter: "coding"; test: string } | { adapter: "practice"; exercise: string }
);
export interface MemoryRecord extends MemoryInput {
  id: string;
  evidence: string[];
  scope: "project";
  status: MemoryStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  verification?: VerificationReceipt;
}
export interface SkillProposalSource { id: string; revision: number; evidenceId: string }
export interface SkillProposalReceipt { evidenceId: string; context: string; result: "passed"; reviewed: true }
export interface SkillProposal {
  id: string;
  context: string;
  title: string;
  markdown: string;
  sources: SkillProposalSource[];
  status: "pending" | "approved" | "rejected" | "withdrawn";
  createdAt: string;
  decidedAt: string | null;
  receipt: SkillProposalReceipt | null;
}
export interface MemoryStore {
  readonly file: string;
  consolidate(context: string): Array<{ title: string; learning: string; sources: SkillProposalSource[] }>;
  propose(context: string, memoryId: string): SkillProposal;
  proposal(id: string): SkillProposal | null;
  proposals(): SkillProposal[];
  approvedSkills(context: string): SkillProposal[];
  decideProposal(id: string, decision: "approved" | "rejected" | "withdrawn", evidence?: SkillProposalReceipt): SkillProposal;
  close(): void;
  get(id: string): MemoryRecord | null;
  list(limit?: number): MemoryRecord[];
  record(value: MemoryInput): MemoryRecord;
  recordExecution(runId: string, value: MemoryInput): MemoryRecord & { reused?: true };
  search(query: string, limit?: number): MemoryRecord[];
  stats(): { schemaVersion: number; search: "fts5" | "keyword" } & Record<MemoryStatus, number>;
  verify(id: string, evidence: VerificationReceipt & { result: "passed"; reviewed: true }): MemoryRecord;
  retrieve(query: string, context: string, adapter?: MemoryAdapter): MemoryRecord[];
  archive(id: string): MemoryRecord | null;
  forget(id: string): boolean;
}
export function openLocalMemoryStore(root?: string, options?: { forceKeyword?: boolean; namespace?: string }): Promise<MemoryStore>;
export function extractExecutionCandidates(observations: unknown[]): Array<Pick<MemoryInput, "type" | "title" | "learning">>;
