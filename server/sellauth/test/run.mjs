import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import worker, { hmacHex } from "../worker.js";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
const stmt = (sql, args = []) => ({
  sql, args,
  bind: (...a) => stmt(sql, a),
  run: async () => { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
  first: async () => sqlite.prepare(sql).get(...args) ?? null,
  all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
});
const DB = {
  prepare: (sql) => stmt(sql),
  batch: async (list) => {
    sqlite.exec("BEGIN");
    try { for (const s of list) sqlite.prepare(s.sql).run(...s.args); sqlite.exec("COMMIT"); }
    catch (e) { sqlite.exec("ROLLBACK"); throw e; }
  },
};
const SECRET = "test_secret_123";
const env = { DB, SELLAUTH_WEBHOOK_SECRET: SECRET, PRODUCTS: JSON.stringify({ 111: { kind: "license", sku: "key-motions", prefix: "LIVE" }, 222: { kind: "credits", amount: 500 }, 333: { kind: "tier", tier: "pro" } }) };
sqlite.prepare("INSERT INTO users (id, email, credits, created_at) VALUES (?1, ?2, 0, ?3)").run("u_123", "buyer@example.com", Date.now());

const base = JSON.parse(fs.readFileSync(new URL("./sample.json", import.meta.url), "utf8"));
const variant = (patch) => { const b = structuredClone(base); patch(b); return b; };
const send = async (body, { sig, raw, ts } = {}) => {
  const text = raw ?? JSON.stringify(body);
  const headers = { "Content-Type": "application/json", "X-Signature": sig ?? (await hmacHex(SECRET, text)) };
  if (ts !== undefined) headers["X-Timestamp"] = String(ts);
  const res = await worker.fetch(new Request("https://x.test/api/webhooks/sellauth", { method: "POST", headers, body: text }), env);
  return { status: res.status, body: await res.text() };
};
const results = [];
const check = (name, cond, info) => { results.push([cond ? "PASS" : "FAIL", name, info]); };

const silence = console.log; console.log = () => {}; const silenceErr = console.error; console.error = () => {};

const first = await send(base);
check("paid license delivered (qty 2 → 2 keys)", first.status === 200 && first.body.split("\n").length === 2 && /^LIVE-/.test(first.body), first);
const again = await send(base);
check("retry returns the SAME keys, no new rows", again.status === 200 && again.body === first.body && sqlite.prepare("SELECT COUNT(*) c FROM licenses").get().c === 2, again);
const parallel = await Promise.all([1, 2, 3].map(() => send(variant((b) => { b.data.item.id = 5002; }))));
const keys = sqlite.prepare("SELECT COUNT(*) c FROM licenses WHERE order_key = '90001:5002'").get().c;
check("parallel duplicates grant once", keys === 2 && parallel.every((r) => r.status === 200 || r.status === 409), parallel.map((r) => r.status));
check("bad signature → 401", (await send(base, { sig: "00".repeat(32) })).status === 401);
check("missing signature → 401", (await worker.fetch(new Request("https://x.test/api/webhooks/sellauth", { method: "POST", body: "{}" }), env)).status === 401);
check("stale timestamp → 401", (await send(base, { ts: Math.floor(Date.now() / 1000) - 3600 })).status === 401);
check("fresh timestamp ok", (await send(variant((b) => { b.data.item.id = 5003; }), { ts: Math.floor(Date.now() / 1000) })).status === 200);
check("unpaid invoice → 409, nothing granted", (await send(variant((b) => { b.data.invoice.status = "pending"; b.data.item.id = 5004; }))).status === 409 && !sqlite.prepare("SELECT 1 FROM deliveries WHERE order_key = '90001:5004'").get());
check("other event ignored → 202", (await send(variant((b) => { b.event = "NOTIFICATION.SHOP_INVOICE_CREATED"; }))).status === 202);
check("missing fields → 400", (await send(variant((b) => { delete b.data.item.id; }))).status === 400);
check("unknown variant → 422", (await send(variant((b) => { b.data.item.variant.id = 999; b.data.item.id = 5005; }))).status === 422);
const c1 = await send(variant((b) => { b.data.item.variant.id = 222; b.data.item.id = 6001; b.data.item.quantity = 3; }));
const c2 = await send(variant((b) => { b.data.item.variant.id = 222; b.data.item.id = 6001; b.data.item.quantity = 3; }));
check("credits added once (3 × 500 = 1500)", c1.status === 200 && c2.status === 200 && sqlite.prepare("SELECT credits FROM users WHERE id = 'u_123'").get().credits === 1500, [c1, c2]);
const noUser = await send(variant((b) => { b.data.item.variant.id = 333; b.data.item.id = 7001; b.data.invoice.email = "ghost@example.com"; b.data.invoice.custom_fields = {}; }));
check("tier for unknown user → 422 and marked failed", noUser.status === 422 && sqlite.prepare("SELECT status FROM deliveries WHERE order_key = '90001:7001'").get().status === "failed", noUser);
sqlite.prepare("INSERT INTO users (id, email, credits, created_at) VALUES ('u_ghost', 'ghost@example.com', 0, 1)").run();
const redo = await send(variant((b) => { b.data.item.variant.id = 333; b.data.item.id = 7001; b.data.invoice.email = "ghost@example.com"; b.data.invoice.custom_fields = {}; }));
check("Redo Delivery after user signs up → granted", redo.status === 200 && sqlite.prepare("SELECT tier FROM users WHERE id = 'u_ghost'").get().tier === "pro", redo);
const reser = JSON.stringify(base, null, 2);
check("signature over re-serialized JSON also accepted", (await send(null, { raw: reser, sig: await hmacHex(SECRET, JSON.stringify(JSON.parse(reser))) })).status === 200);

const noEmail = await send(variant((b) => { b.data.item.id = 8001; delete b.data.invoice.email; b.data.invoice.custom_fields = { user_id: "nobody" }; }));
check("license with unknown user_id and no email → 422, not 500", noEmail.status === 422 && noEmail.body === "user_not_found", noEmail);
const byId = await send(variant((b) => { b.data.item.id = 8002; delete b.data.invoice.email; }));
check("license by user_id only uses the member's email", byId.status === 200 && sqlite.prepare("SELECT email FROM licenses WHERE order_key = '90001:8002'").get()?.email === "buyer@example.com", byId);
console.log = silence; console.error = silenceErr;
for (const r of results) console.log(r[0], r[1], r[0] === "FAIL" ? JSON.stringify(r[2]) : "");
console.log(results.filter((r) => r[0] === "PASS").length + "/" + results.length + " passed");
process.exit(results.every((r) => r[0] === "PASS") ? 0 : 1);
