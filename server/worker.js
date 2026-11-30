const TTL = 30 * 60 * 1000;
const LIMIT = 20;
const FILES = /^\/code\/([a-z0-9-]+)\/(react\.jsx|js\.html)$/;
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const norm = (v) => String(v || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
const hmac = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function sign(env, data) {
  const body = b64u(enc.encode(JSON.stringify(data)));
  const sig = b64u(await crypto.subtle.sign("HMAC", await hmac(env.SECRET), enc.encode(body)));
  return body + "." + sig;
}

async function check(env, token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmac(env.SECRET), fromB64u(sig), enc.encode(body));
    if (!ok) return null;
    const data = JSON.parse(dec.decode(fromB64u(body)));
    return data.exp > Date.now() ? data : null;
  } catch (e) {
    return null;
  }
}

async function limited(env, ip) {
  if (!env.RL || !ip) return false;
  const key = "rl:" + ip;
  const n = Number((await env.RL.get(key)) || 0);
  if (n >= LIMIT) return true;
  await env.RL.put(key, String(n + 1), { expirationTtl: 60 });
  return false;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!env.SECRET) return json({ ok: false, error: "not_configured" }, 500);

    const url = new URL(req.url);
    const ip = norm(req.headers.get("CF-Connecting-IP"));

    if (url.pathname === "/health") return json({ ok: true });

    if (url.pathname === "/verify" && req.method === "POST") {
      if (await limited(env, ip)) return json({ ok: false, error: "rate_limited" }, 429);
      let body = {};
      try { body = await req.json(); } catch (e) { body = {}; }
      if (!ip || norm(body.ip) !== ip) return json({ ok: false, error: "ip_mismatch" }, 403);
      const exp = Date.now() + TTL;
      return json({ ok: true, exp, token: await sign(env, { ip, exp }) });
    }

    const m = url.pathname.match(FILES);
    if (m && req.method === "GET") {
      const data = await check(env, (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
      if (!data || data.ip !== ip) return json({ ok: false, error: "unauthorized" }, 401);
      const text = await env.CODE.get(m[1] + "/" + m[2]);
      if (text === null) return json({ ok: false, error: "not_found" }, 404);
      return new Response(text, { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }

    return json({ ok: false, error: "not_found" }, 404);
  },
};
