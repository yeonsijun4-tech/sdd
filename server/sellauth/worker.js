const MAX_BODY = 64 * 1024;
const STALE_MS = 2 * 60 * 1000;
const DYNAMIC_EVENTS = new Set(["INVOICE.ITEM.DELIVER-DYNAMIC"]);
const PAID = new Set(["paid", "completed", "complete", "processed", "delivered", "success", "succeeded"]);
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const enc = new TextEncoder();

export class DeliveryError extends Error {
  constructor(status, code, detail = "") {
    super(detail || code);
    this.status = status;
    this.code = code;
  }
}

const log = (level, rid, msg, extra = {}) => {
  const line = JSON.stringify({ level, rid, msg, ...extra, at: new Date().toISOString() });
  if (level === "error") console.error(line); else console.log(line);
};

const text = (status, body, rid) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Request-Id": rid } });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export const hmacHex = async (secret, data) => {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
};

const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

const safeEqual = (a, b) => {
  const x = String(a || "").trim().toLowerCase(), y = String(b || "").trim().toLowerCase();
  if (!x || x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
};

const pick = (obj, paths) => {
  for (const p of paths) {
    const v = p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};

const fieldValue = (fields, names) => {
  if (!fields) return undefined;
  const wanted = names.map((n) => n.toLowerCase());
  if (Array.isArray(fields)) {
    for (const f of fields) {
      const name = String(f.name ?? f.key ?? f.label ?? "").toLowerCase();
      if (wanted.includes(name)) return f.value ?? f.answer;
    }
    return undefined;
  }
  for (const [k, v] of Object.entries(fields)) if (wanted.includes(k.toLowerCase())) return v;
  return undefined;
};

export function extract(body, env = {}) {
  const d = body && typeof body.data === "object" && body.data ? body.data : body || {};
  const fields = pick(d, ["item.custom_fields", "invoice.custom_fields", "custom_fields"]);
  const userField = (env.USER_ID_FIELD || "user_id,userId,uid").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    event: pick(body, ["event", "type"]),
    invoiceId: pick(d, ["invoice.id", "invoice_id", "item.invoice_id"]),
    itemId: pick(d, ["item.id", "invoice_item_id", "item_id"]),
    status: pick(d, ["invoice.status", "status"]),
    email: String(pick(d, ["invoice.email", "email", "customer.email", "invoice.customer.email"]) || "").trim().toLowerCase(),
    variantId: pick(d, ["item.variant.id", "item.variant_id", "variant_id", "variant.id"]),
    productId: pick(d, ["item.product.id", "item.product_id", "product_id", "product.id"]),
    quantity: Number(pick(d, ["item.quantity", "quantity"]) ?? 1),
    userId: fieldValue(fields, userField),
  };
}

const loadCatalog = (env) => {
  try { return JSON.parse(env.PRODUCTS || "{}"); } catch (e) { throw new DeliveryError(500, "products_config_invalid", e.message); }
};

export const makeKey = (prefix = "LIVE") => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = [...bytes].map((b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join("");
  return `${prefix}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
};

async function verify(req, raw, env, rid) {
  const sig = req.headers.get("x-signature");
  if (!sig) throw new DeliveryError(401, "missing_signature");
  let ok = safeEqual(await hmacHex(env.SELLAUTH_WEBHOOK_SECRET, raw), sig);
  let body = null;
  try { body = JSON.parse(raw); } catch (e) { body = null; }
  if (!ok && body) ok = safeEqual(await hmacHex(env.SELLAUTH_WEBHOOK_SECRET, JSON.stringify(body)), sig);
  if (!ok) throw new DeliveryError(401, "invalid_signature");
  if (!body || typeof body !== "object") throw new DeliveryError(400, "invalid_json");
  const tsRaw = req.headers.get("x-timestamp") || req.headers.get("x-sellauth-timestamp") || req.headers.get("x-webhook-timestamp");
  if (tsRaw) {
    const n = Number(tsRaw), sec = n > 1e12 ? n / 1000 : n, tol = Number(env.TIMESTAMP_TOLERANCE_SEC || 300);
    if (!Number.isFinite(sec) || Math.abs(Date.now() / 1000 - sec) > tol) throw new DeliveryError(401, "stale_timestamp");
  }
  log("info", rid, "signature_ok");
  return body;
}

function validate(f, catalog) {
  const missing = ["invoiceId", "itemId", "variantId"].filter((k) => f[k] === undefined || f[k] === null || f[k] === "");
  if (!f.email && !f.userId) missing.push("email_or_user_id");
  if (missing.length) throw new DeliveryError(400, "missing_fields", missing.join(","));
  if (!Number.isInteger(f.quantity) || f.quantity < 1 || f.quantity > 100) throw new DeliveryError(400, "invalid_quantity", String(f.quantity));
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) throw new DeliveryError(400, "invalid_email");
  const product = catalog[String(f.variantId)];
  if (!product) throw new DeliveryError(422, "unknown_variant", String(f.variantId));
  if (!["license", "credits", "tier"].includes(product.kind)) throw new DeliveryError(500, "unknown_product_kind", String(product.kind));
  return product;
}

async function claim(db, orderKey, f, idem, payloadHash, rid) {
  const now = Date.now();
  const ins = await db.prepare(
    "INSERT INTO deliveries (order_key, invoice_id, item_id, email, variant_id, quantity, status, idem_key, payload_hash, attempts, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'processing', ?7, ?8, 1, ?9, ?9) ON CONFLICT(order_key) DO NOTHING"
  ).bind(orderKey, String(f.invoiceId), String(f.itemId), f.email || null, String(f.variantId), f.quantity, idem, payloadHash, now).run();
  if (ins.meta.changes === 1) return { fresh: true };
  const row = await db.prepare("SELECT status, response, updated_at, payload_hash FROM deliveries WHERE order_key = ?1").bind(orderKey).first();
  if (row && row.status === "delivered") {
    log("info", rid, "replay_delivered", { orderKey, samePayload: row.payload_hash === payloadHash });
    return { replay: row.response };
  }
  const re = await db.prepare(
    "UPDATE deliveries SET status = 'processing', attempts = attempts + 1, error = NULL, updated_at = ?2 WHERE order_key = ?1 AND (status = 'failed' OR (status = 'processing' AND updated_at < ?3))"
  ).bind(orderKey, now, now - STALE_MS).run();
  if (re.meta.changes === 1) { log("info", rid, "reclaimed", { orderKey, previous: row && row.status }); return { fresh: false }; }
  throw new DeliveryError(409, "delivery_in_progress");
}

async function findUser(db, f) {
  if (f.userId) {
    const u = await db.prepare("SELECT id, email FROM users WHERE id = ?1").bind(String(f.userId)).first();
    if (u) return u;
  }
  if (f.email) return db.prepare("SELECT id, email FROM users WHERE email = ?1 COLLATE NOCASE").bind(f.email).first();
  return null;
}

async function grant(db, orderKey, f, product, user) {
  const now = Date.now(), stmts = [], lines = [];
  if (product.kind === "license") {
    const owner = f.email || (user && user.email);
    if (!owner) throw new DeliveryError(422, "user_not_found", `user_id=${f.userId}`);
    for (let i = 0; i < f.quantity; i++) {
      const key = makeKey(product.prefix || "LIVE");
      stmts.push(db.prepare("INSERT INTO licenses (license_key, sku, email, user_id, invoice_id, order_key, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").bind(key, product.sku, owner, user ? user.id : null, String(f.invoiceId), orderKey, now));
      lines.push(key);
    }
  } else {
    if (!user) throw new DeliveryError(422, "user_not_found", f.userId ? `user_id=${f.userId}` : `email=${f.email}`);
    if (product.kind === "credits") {
      const amount = Number(product.amount) * f.quantity;
      if (!Number.isFinite(amount) || amount <= 0) throw new DeliveryError(500, "invalid_credit_amount");
      stmts.push(db.prepare("UPDATE users SET credits = credits + ?2 WHERE id = ?1").bind(user.id, amount));
      stmts.push(db.prepare("INSERT INTO ledger (user_id, delta, reason, order_key, created_at) VALUES (?1, ?2, 'sellauth_purchase', ?3, ?4)").bind(user.id, amount, orderKey, now));
      for (let i = 0; i < f.quantity; i++) lines.push(`${product.amount} credits added to ${user.email}`);
    } else {
      stmts.push(db.prepare("UPDATE users SET tier = ?2 WHERE id = ?1").bind(user.id, product.tier));
      stmts.push(db.prepare("INSERT INTO ledger (user_id, delta, reason, order_key, created_at) VALUES (?1, 0, ?2, ?3, ?4)").bind(user.id, `tier:${product.tier}`, orderKey, now));
      for (let i = 0; i < f.quantity; i++) lines.push(`${product.tier} access is now active for ${user.email}`);
    }
  }
  const response = lines.join("\n");
  stmts.push(db.prepare("UPDATE deliveries SET status = 'delivered', user_id = ?2, response = ?3, updated_at = ?4 WHERE order_key = ?1 AND status = 'processing'").bind(orderKey, user ? user.id : null, response, now));
  await db.batch(stmts);
  return response;
}

export async function handle(req, env) {
  const rid = crypto.randomUUID();
  let orderKey = null;
  try {
    const url = new URL(req.url);
    if (url.pathname === "/health") return text(200, "ok", rid);
    if (url.pathname !== (env.WEBHOOK_PATH || "/api/webhooks/sellauth")) throw new DeliveryError(404, "not_found");
    if (req.method !== "POST") throw new DeliveryError(405, "method_not_allowed");
    if (!env.SELLAUTH_WEBHOOK_SECRET || !env.DB) throw new DeliveryError(500, "server_not_configured");
    if (Number(req.headers.get("content-length") || 0) > MAX_BODY) throw new DeliveryError(413, "payload_too_large");
    const raw = await req.text();
    if (raw.length > MAX_BODY) throw new DeliveryError(413, "payload_too_large");
    const body = await verify(req, raw, env, rid);
    const f = extract(body, env);
    if (f.event && !DYNAMIC_EVENTS.has(String(f.event).toUpperCase())) {
      log("info", rid, "event_ignored", { event: f.event });
      return text(202, "ignored", rid);
    }
    if (f.status && !PAID.has(String(f.status).toLowerCase())) throw new DeliveryError(409, "invoice_not_paid", String(f.status));
    const product = validate(f, loadCatalog(env));
    orderKey = `${f.invoiceId}:${f.itemId}`;
    const idem = req.headers.get("x-idempotency-key") || req.headers.get("idempotency-key") || null;
    log("info", rid, "delivery_start", { orderKey, idem, variant: f.variantId, qty: f.quantity, kind: product.kind });
    const c = await claim(env.DB, orderKey, f, idem, await sha256(raw), rid);
    if (c.replay !== undefined) return text(200, c.replay, rid);
    const user = await findUser(env.DB, f);
    const response = await grant(env.DB, orderKey, f, product, user);
    log("info", rid, "delivered", { orderKey, user: user ? user.id : null, lines: response.split("\n").length });
    return text(200, response, rid);
  } catch (e) {
    const status = e instanceof DeliveryError ? e.status : 500;
    const code = e instanceof DeliveryError ? e.code : "internal_error";
    if (orderKey && status !== 409) {
      try {
        await env.DB.prepare("UPDATE deliveries SET status = 'failed', error = ?2, updated_at = ?3 WHERE order_key = ?1 AND status = 'processing'").bind(orderKey, `${code}: ${e.message}`.slice(0, 500), Date.now()).run();
      } catch (e2) {
        log("error", rid, "mark_failed_error", { orderKey, error: String(e2 && e2.message) });
      }
    }
    log(status >= 500 ? "error" : "info", rid, "delivery_rejected", { status, code, detail: e.message, orderKey });
    return text(status, code, rid);
  }
}

export default { fetch: (req, env) => handle(req, env) };
