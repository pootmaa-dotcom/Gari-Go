#!/usr/bin/env node
/**
 * Proves an uploaded seller document survives a backup and a restore.
 *
 *   node scripts/upload-fixture.mjs upload <baseUrl>   prints the sha256 of what it uploaded
 *   node scripts/upload-fixture.mjs check  <baseUrl> <sha256>
 *
 * The bytes are generated here, so the check compares what came back from the
 * restored copy against the same bytes, not against a stored copy of them.
 */
import { createHash } from "node:crypto";

const [, , mode, baseUrl, expected] = process.argv;
if (!mode || !baseUrl) {
  console.error("usage: upload-fixture.mjs upload|check <baseUrl> [sha256]");
  process.exit(2);
}
const BASE = baseUrl.replace(/\/$/, "");

/** Deterministic bytes: the same document every run, with a recognisable header. */
function documentBytes() {
  const body = Buffer.alloc(4096, 0x20);
  Buffer.from("%PDF-1.4\n% Gari Go document fixture\n").copy(body, 0);
  Buffer.from("\n%%EOF\n").copy(body, body.length - 7);
  return body;
}

async function login() {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "+201000000001", password: "Passw0rd!23" }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  return (await res.json()).accessToken;
}

const sha = (buffer) => createHash("sha256").update(buffer).digest("hex");

if (mode === "upload") {
  const token = await login();
  const bytes = documentBytes();
  const res = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`, {
    method: "POST",
    headers: { "content-type": "application/pdf", authorization: `Bearer ${token}` },
    body: bytes,
  });
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${await res.text()}`);
  console.log(sha(bytes));
} else if (mode === "check") {
  const token = await login();
  const res = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (res.status !== 200) {
    console.error(`the restored copy did not serve the file: ${res.status}`);
    process.exit(1);
  }
  const got = sha(Buffer.from(await res.arrayBuffer()));
  if (got !== expected) {
    console.error(`the restored file differs: ${got} != ${expected}`);
    process.exit(1);
  }
  console.log(got);
} else {
  console.error(`unknown mode ${mode}`);
  process.exit(2);
}
