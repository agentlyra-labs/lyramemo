import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openLocalMemoryStore } from "../standalone.js";

test("persistence, project isolation and reviewed retrieval", async () => {
  const root = await mkdtemp(join(tmpdir(), "memory-test-"));
  const other = await mkdtemp(join(tmpdir(), "memory-other-"));
  let store, isolated;
  try {
    store = await openLocalMemoryStore(root);
    const item = store.record({type:"corrective",title:"Pagination",learning:"Preserve existing pagination edges.",evidence:["test:one"]});
    assert.equal(item.status,"candidate");
    assert.deepEqual(store.retrieve("pagination","project"),[]);
    assert.throws(()=>store.verify(item.id,{adapter:"coding",test:"pagination",evidenceId:"test:one",context:"project",result:"passed",reviewed:false}));
    store.verify(item.id,{adapter:"coding",test:"pagination",evidenceId:"test:one",context:"project",result:"passed",reviewed:true});
    assert.equal(store.retrieve("pagination","project")[0].id,item.id);
    assert.deepEqual(store.retrieve("pagination","other"),[]);
    store.close(); store = undefined;
    store = await openLocalMemoryStore(root,{forceKeyword:true});
    assert.equal(store.search("pagination")[0].id,item.id);
    isolated = await openLocalMemoryStore(other);
    assert.equal(isolated.get(item.id),null);
    assert.equal(store.forget(item.id),true);
    assert.equal(store.get(item.id),null);
  } finally { store?.close(); isolated?.close(); await rm(root,{recursive:true,force:true}); await rm(other,{recursive:true,force:true}); }
});

test("skill proposals require corroboration and separate approval", async () => {
  const root = await mkdtemp(join(tmpdir(),"memory-skill-"));
  const store = await openLocalMemoryStore(root);
  try {
    const add = id => {
      const item = store.record({type:"corrective",title:"Pagination",learning:"Preserve pagination edges.",evidence:[id]});
      return store.verify(item.id,{adapter:"coding",test:"pagination",evidenceId:id,context:"project",result:"passed",reviewed:true});
    };
    const first = add("test:one");
    assert.throws(()=>store.propose("project",first.id));
    add("test:two");
    const proposal = store.propose("project",first.id);
    assert.equal(proposal.status,"pending");
    const receipt = {context:"project",result:"passed",reviewed:true};
    assert.throws(()=>store.decideProposal(proposal.id,"approved",{...receipt,evidenceId:"test:one"}));
    assert.equal(store.decideProposal(proposal.id,"approved",{...receipt,evidenceId:"test:three"}).status,"approved");
    assert.equal(store.approvedSkills("project")[0].id,proposal.id);
    assert.deepEqual(store.approvedSkills("other"),[]);
    store.archive(first.id);
    assert.deepEqual(store.approvedSkills("project"),[]);
  } finally { store.close(); await rm(root,{recursive:true,force:true}); }
});

test("bridge round trips multilingual text and rejects unknown operations", async () => {
  const root = await mkdtemp(join(tmpdir(),"memory-bridge-"));
  const cli = fileURLToPath(new URL("../bridge-cli.js",import.meta.url));
  try {
    const run = request => spawnSync(process.execPath,[cli],{cwd:root,input:JSON.stringify(request),encoding:"utf8"});
    const response = run({version:1,operation:"record",params:{value:{type:"semantic",title:"తెలుగు",learning:"日本語"}}});
    assert.equal(response.status,0,response.stderr);
    assert.equal(JSON.parse(response.stdout).result.learning,"日本語");
    assert.equal(run({version:1,operation:"syncBase"}).status,1);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("qualification rejects routine changes and duplicates without indexing them", async () => {
  const root = await mkdtemp(join(tmpdir(),"memory-qualification-"));
  const store = await openLocalMemoryStore(root);
  try {
    const value = {type:"corrective",title:"Counter reset",learning:"Handle independent counters independently.",evidence:["test:one"]};
    assert.equal(store.qualify(value).reason,"insufficient_reusable_learning");
    assert.equal(store.list().length,0);
    const qualified = {...value,qualification:{novel:true,reusable:true,futureValue:true}};
    assert.equal(store.qualify({...qualified,evidence:[]}).reason,"missing_evidence");
    assert.equal(store.qualify(qualified).memory.status,"candidate");
    assert.equal(store.qualify(qualified).reason,"duplicate");
    assert.equal(store.list().length,1);
    assert.equal(store.assessments().length,4);
    assert.deepEqual(store.retrieve("counter","project"),[]);
  } finally { store.close(); await rm(root,{recursive:true,force:true}); }
});
