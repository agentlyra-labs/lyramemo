import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("package identity is lyramemo", async () => {
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.equal(pkg.name, "lyramemo");
  assert.deepEqual(pkg.bin, { lyramemo: "./bridge-cli.js" });
  assert.match(pkg.repository.url, /agentlyra-labs\/lyramemo/);
  assert.equal(pkg.private, true);
});

test("CLI stores project data under .lyramemo", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lyramemo-"));
  const run = spawnSync(process.execPath, [join(root, "bridge-cli.js")], {
    cwd, input: JSON.stringify({ version: 1, operation: "stats" }), encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).ok, true);
  assert.ok((await stat(join(cwd, ".lyramemo", "memory"))).isDirectory());
  assert.deepEqual((await readdir(cwd)).filter(name => name.startsWith(".")), [".lyramemo"]);
});

test("no tracked source mentions the former name", async () => {
  const files = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  const former = new RegExp(["memory", "engine"].join("[-_ ]?"), "i");
  for (const file of files) {
    if (file === "test/rebrand.test.js") continue;
    assert.ok(!former.test(file) && !former.test(await readFile(join(root, file), "utf8")), file);
  }
});
