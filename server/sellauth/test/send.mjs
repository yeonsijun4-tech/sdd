import crypto from "node:crypto";
import fs from "node:fs";

const url = process.argv[2] || "http://127.0.0.1:8787/api/webhooks/sellauth";
const file = process.argv[3] || new URL("./sample.json", import.meta.url);
const secret = process.env.SELLAUTH_WEBHOOK_SECRET;
if (!secret) { console.error("Set SELLAUTH_WEBHOOK_SECRET first."); process.exit(1); }
const body = JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8")));
const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");
const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Signature": signature, "X-Timestamp": String(Math.floor(Date.now() / 1000)), "X-Idempotency-Key": crypto.randomUUID() },
  body,
});
console.log(res.status, res.headers.get("x-request-id"));
console.log(await res.text());
