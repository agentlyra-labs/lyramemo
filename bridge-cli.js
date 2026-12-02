#!/usr/bin/env node
import { dispatchMemoryRequest } from "./bridge.js";
const chunks = [];
let size = 0;
try {
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) throw new Error("Request too large.");
    chunks.push(chunk);
  }
  const result = await dispatchMemoryRequest(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  process.stdout.write(JSON.stringify({ version: 1, ok: true, result }) + "\n");
} catch (error) {
  process.stdout.write(JSON.stringify({ version: 1, ok: false, error: error.message }) + "\n");
  process.exitCode = 1;
}
