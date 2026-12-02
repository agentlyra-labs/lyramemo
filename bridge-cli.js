#!/usr/bin/env node
import { dispatchMemoryRequest } from "./bridge.js";
let input = "";
try {
  for await (const chunk of process.stdin) {
    input += chunk.toString();
    if (Buffer.byteLength(input) > 65536) throw new Error("Request too large.");
  }
  const result = await dispatchMemoryRequest(JSON.parse(input));
  process.stdout.write(JSON.stringify({ version: 1, ok: true, result }) + "\n");
} catch (error) {
  process.stdout.write(JSON.stringify({ version: 1, ok: false, error: error.message }) + "\n");
  process.exitCode = 1;
}
