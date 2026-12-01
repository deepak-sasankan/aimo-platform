import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { request } from "node:http";
import { createApp } from "../src/server/app.js";
import { DEMO_PASSWORD, LoginLimiter, Tokens } from "../src/server/auth.js";

let server: Server, base = "", dir = "", clock = 1_000_000;
before(async () => { dir = mkdtempSync(join(tmpdir(), "aimo-")); server = createApp({ dataDir: dir, sessionSecret: "test-secret", webDir: join(dir, "none"), now: () => clock }); await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(server.address() as { port: number }).port}`; });
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

async function api(path: string, o: { method?: string; token?: string; body?: unknown } = {}) {
  const r = await fetch(base + path, { method: o.method ?? (o.body !== undefined ? "POST" : "GET"), headers: { "content-type": "application/json", ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  const text = await r.text(); let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: r.status, json, text, headers: r.headers };
}
const login = async (email: string) => (await api("/api/auth/login", { body: { email, password: DEMO_PASSWORD } })).json.token as string;
const OWNER = "j.dawson@nexus.example", ANALYST = "s.rajan@nexus.example", CLIENT = "n.ecoshop@ecoshop.example";
const BRIEF = { campaign: "product launch", platforms: ["linkedin", "x"], topic: "Eco bottles", audience: "runners", voice: "friendly", goal: "leads" };

test("health and overview are public; everything else needs a session", async () => {
  assert.equal((await api("/api/health")).status, 200);
  const o = await api("/api/overview"); assert.equal(o.json.clients, 4);
  for (const p of ["/api/me", "/api/clients", "/api/dashboard?client=ecoshop", "/api/report?client=ecoshop", "/api/seo/overview?client=ecoshop"]) assert.equal((await api(p)).status, 401, p);
  assert.equal((await api("/api/me", { token: "garbage" })).status, 401); assert.equal((await api("/api/me", { token: "a.b" })).status, 401);
});

test("login validation, wrong credentials, no user enumeration", async () => {
  assert.equal((await api("/api/auth/login", { body: {} })).status, 400); assert.equal((await api("/api/auth/login", { body: { email: OWNER, password: 5 } })).status, 400);
  assert.equal((await api("/api/auth/login", { body: { email: "x".repeat(300), password: "a" } })).status, 400);
  const bad = await api("/api/auth/login", { body: { email: OWNER, password: "nope" } }); assert.equal(bad.status, 401);
  const ghost = await api("/api/auth/login", { body: { email: "ghost@x.example", password: "nope" } }); assert.equal(ghost.json.error, bad.json.error);
  const ok = await api("/api/auth/login", { body: { email: OWNER.toUpperCase(), password: DEMO_PASSWORD } }); assert.equal(ok.status, 200); assert.equal(ok.json.user.role, "owner"); assert.ok(!("hash" in ok.json.user) && !("salt" in ok.json.user));
});

test("five failed attempts lock the email, then it recovers after the window", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await api("/api/auth/login", { body: { email: ANALYST, password: "bad" + i } })).status, 401);
  const locked = await api("/api/auth/login", { body: { email: ANALYST, password: DEMO_PASSWORD } }); assert.equal(locked.status, 429); assert.ok(locked.headers.get("retry-after"));
  assert.equal((await api("/api/auth/login", { body: { email: OWNER, password: DEMO_PASSWORD } })).status, 200, "other accounts unaffected");
  clock += 16 * 60 * 1000; assert.equal((await api("/api/auth/login", { body: { email: ANALYST, password: DEMO_PASSWORD } })).status, 200);
});

test("limiter and token units", () => {
  let t = 0; const l = new LoginLimiter(() => t, 3, 1000); l.fail("a"); l.fail("a"); t = 2000; l.fail("a"); assert.equal(l.retryAfter("a"), 0); l.fail("a"); l.fail("a"); assert.ok(l.retryAfter("a") > 0); l.ok("a"); assert.equal(l.retryAfter("a"), 0);
  const k = new Tokens(Buffer.from("s"), 1000, () => t); const tok = k.issue(OWNER); assert.equal(k.verify(tok)?.email, OWNER);
  const [, s] = tok.split("."); const forged = Buffer.from(JSON.stringify({ e: CLIENT, x: 9e15 })).toString("base64url");
  assert.equal(k.verify(`${forged}.${s}`), undefined); assert.equal(new Tokens(Buffer.from("o"), 1000, () => t).verify(tok), undefined); t += 1001; assert.equal(k.verify(tok), undefined);
});

test("client access follows role and tenant", async () => {
  const o = await login(OWNER), c = await login(CLIENT);
  assert.equal((await api("/api/clients", { token: o })).json.length, 4); assert.deepEqual((await api("/api/clients", { token: c })).json.map((x: any) => x.id), ["ecoshop"]);
  for (const p of ["dashboard", "seo/overview", "content/calendar", "report", "predictions", "integrations", "activity", "brand"]) { assert.equal((await api(`/api/${p}?client=volttech`, { token: c })).status, 403, p); assert.equal((await api(`/api/${p}?client=ecoshop`, { token: c })).status, 200, p); }
  assert.equal((await api("/api/dashboard", { token: o })).status, 400); assert.equal((await api("/api/dashboard?client=nope", { token: o })).status, 400);
});

test("dashboard: range/channel validation, data, empty-channel selection", async () => {
  const o = await login(OWNER); const d = await api("/api/dashboard?client=ecoshop&range=30", { token: o });
  assert.equal(d.status, 200); assert.equal(d.json.trend.length, 30); assert.ok(d.json.totals.revenue > 0); assert.ok(d.json.insights.length > 0);
  assert.equal((await api("/api/dashboard?client=ecoshop&range=7", { token: o })).json.trend.length, 7);
  for (const bad of ["range=5", "range=abc", "range=-1", "range=30.5", "channels=bogus"]) assert.equal((await api(`/api/dashboard?client=ecoshop&${bad}`, { token: o })).status, 400, bad);
  const one = await api("/api/dashboard?client=ecoshop&channels=organic", { token: o }); assert.deepEqual(one.json.channels, ["organic"]);
  const disconnected = await api("/api/dashboard?client=luxhome&channels=email", { token: o }); assert.equal(disconnected.status, 200); assert.equal(disconnected.json.hasData, false); assert.equal(disconnected.json.totals.revenue, 0);
  const none = await api("/api/dashboard?client=ecoshop&channels=", { token: o }); assert.equal(none.status, 200); assert.equal(none.json.hasData, false); assert.equal(none.json.totals.revenue, 0);
  const dup = await api("/api/dashboard?client=ecoshop&channels=organic,organic", { token: o }); assert.equal(dup.json.totals.revenue, one.json.totals.revenue, "duplicate channel ids do not double count");
  for (const id of ["ecoshop", "volttech", "luxhome", "greenleaf"]) assert.equal((await api(`/api/dashboard?client=${id}`, { token: o })).status, 200);
});

test("integrations: status, sync permissions, not-connected conflict", async () => {
  const o = await login(OWNER), c = await login(CLIENT);
  const list = await api("/api/integrations?client=luxhome", { token: o }); assert.equal(list.json.find((i: any) => i.id === "mailchimp").status, "setup_required"); assert.ok(list.json.every((i: any) => i.sample === true));
  assert.equal((await api("/api/integrations/mailchimp/sync?client=luxhome", { token: o, body: {} })).status, 409);
  assert.equal((await api("/api/integrations/nope/sync?client=luxhome", { token: o, body: {} })).status, 404);
  assert.equal((await api("/api/integrations/ga4/sync?client=ecoshop", { token: c, body: {} })).status, 403, "client users are read-only");
  const s = await api("/api/integrations/ga4/sync?client=ecoshop", { token: o, body: {} }); assert.equal(s.status, 200); assert.ok(s.json.lastSync);
  assert.ok((await api("/api/integrations?client=ecoshop", { token: o })).json.find((i: any) => i.id === "ga4").lastSync);
});

test("seo: overview, audit and clustering with validation and role checks", async () => {
  const o = await login(OWNER), c = await login(CLIENT);
  assert.ok((await api("/api/seo/overview?client=ecoshop", { token: o })).json.keywords.length > 0); assert.equal((await api("/api/seo/roadmap?client=ecoshop", { token: o })).json.length, 3);
  const a = await api("/api/seo/audit?client=ecoshop", { token: o, body: { html: "<html><head><title>t</title></head><body><h1>x</h1></body></html>" } }); assert.equal(a.status, 200); assert.ok(a.json.checks.length > 5);
  for (const bad of [{}, { html: "" }, { html: 5 }, { html: "plain text no tags" }]) assert.equal((await api("/api/seo/audit?client=ecoshop", { token: o, body: bad })).status, 400);
  assert.equal((await api("/api/seo/audit?client=ecoshop", { token: o, body: { html: "<p>" + "x".repeat(500_001) + "</p>" } })).status, 400);
  assert.equal((await api("/api/seo/cluster?client=ecoshop", { token: o, body: { keywords: ["running shoes", "best running shoes", "yoga mat"] } })).json.length, 2);
  assert.equal((await api("/api/seo/cluster?client=ecoshop", { token: o, body: { keywords: [] } })).status, 400);
  assert.equal((await api("/api/seo/audit?client=ecoshop", { token: c, body: { html: "<p>x</p>" } })).status, 403);
});

test("content: generate, calendar lifecycle, approvals, role rules, tenant isolation", async () => {
  const o = await login(OWNER), an = await login(ANALYST), c = await login(CLIENT);
  const g = await api("/api/content/generate?client=ecoshop", { token: an, body: { brief: BRIEF } }); assert.equal(g.status, 200); assert.equal(g.json.length, 6);
  assert.equal((await api("/api/content/generate?client=ecoshop", { token: an, body: { brief: { ...BRIEF, platforms: [] } } })).status, 400);
  assert.equal((await api("/api/content/generate?client=ecoshop", { token: c, body: { brief: BRIEF } })).status, 403);
  for (const bad of [{ start: "2026-02-30", days: 7 }, { start: "2026-12-01", days: 3 }, { start: "2026-12-01", days: "7" }, { days: 7 }]) assert.equal((await api("/api/content/calendar?client=ecoshop", { token: an, body: { brief: BRIEF, ...bad } })).status, 400);
  const cal = await api("/api/content/calendar?client=ecoshop", { token: an, body: { brief: BRIEF, start: "2026-12-01", days: 14 } }); assert.equal(cal.status, 201); assert.ok(cal.json.length > 0); assert.ok(cal.json.every((i: any) => i.status === "pending"));
  assert.equal((await api("/api/content/calendar?client=volttech", { token: o })).json.length, 0, "other client's calendar untouched");
  const id = cal.json[0].id, id2 = cal.json[1].id;
  assert.equal((await api(`/api/content/${id}/decision?client=ecoshop`, { token: c, body: { decision: "maybe" } })).status, 400);
  const ap = await api(`/api/content/${id}/decision?client=ecoshop`, { token: c, body: { decision: "approved" } }); assert.equal(ap.status, 200); assert.equal(ap.json.status, "approved"); assert.match(ap.json.decidedBy, /Ecoshop|Priya|N\./i);
  assert.equal((await api(`/api/content/${id}/decision?client=ecoshop`, { token: o, body: { decision: "rejected" } })).status, 409, "decision is final");
  assert.equal((await api(`/api/content/${id2}/decision?client=volttech`, { token: o, body: { decision: "approved" } })).status, 404, "post ids do not leak across clients");
  assert.equal((await api(`/api/content/p999999/decision?client=ecoshop`, { token: o, body: { decision: "approved" } })).status, 404);
  assert.equal((await api("/api/content/clear?client=ecoshop", { token: c, body: {} })).status, 403);
  assert.ok((await api("/api/activity?client=ecoshop", { token: o })).json.some((x: any) => /Approved/.test(x.text)));
  assert.equal((await api("/api/content/clear?client=ecoshop", { token: an, body: {} })).status, 200); assert.equal((await api("/api/content/calendar?client=ecoshop", { token: o })).json.length, 0);
});

test("calendar capacity is enforced", async () => {
  const o = await login(OWNER); const all = { ...BRIEF, platforms: ["instagram", "linkedin", "x", "facebook", "tiktok"] }; let last = 201;
  for (let i = 0; i < 12 && last === 201; i++) last = (await api("/api/content/calendar?client=greenleaf", { token: o, body: { brief: all, start: "2026-12-01", days: 30 } })).status;
  assert.equal(last, 409); assert.ok((await api("/api/content/calendar?client=greenleaf", { token: o })).json.length <= 300);
});

test("reports: formats, white-label brand, owner-only branding, escaping", async () => {
  const o = await login(OWNER), an = await login(ANALYST), c = await login(CLIENT);
  assert.equal((await api("/api/report?client=ecoshop&format=json&style=detailed", { token: an })).status, 200);
  const csv = await api("/api/report?client=ecoshop&format=csv&range=60", { token: c }); assert.equal(csv.status, 200); assert.match(csv.headers.get("content-type")!, /text\/csv/); assert.match(csv.headers.get("content-disposition")!, /ecoshop-report-60d\.csv/);
  assert.equal((await api("/api/report?client=ecoshop&format=html", { token: o })).status, 200); assert.equal((await api("/api/report?client=ecoshop&format=md", { token: o })).status, 200);
  for (const bad of ["format=pdf", "style=fancy", "range=3"]) assert.equal((await api(`/api/report?client=ecoshop&${bad}`, { token: o })).status, 400, bad);
  assert.equal((await api("/api/brand?client=ecoshop", { token: an, body: { name: "X", color: "#112233" } })).status, 403); assert.equal((await api("/api/brand?client=ecoshop", { token: c, body: { name: "X", color: "#112233" } })).status, 403);
  for (const bad of [{}, { name: "X", color: "red" }, { name: "", color: "#112233" }]) assert.equal((await api("/api/brand?client=ecoshop", { token: o, body: bad })).status, 400);
  assert.equal((await api("/api/brand?client=ecoshop", { token: o, body: { name: "<img src=x onerror=alert(1)>", color: "#112233" } })).status, 200);
  const html = await api("/api/report?client=ecoshop&format=html", { token: c }); assert.ok(!html.text.includes("<img src=x")); assert.ok(html.text.includes("&lt;img")); assert.ok(html.text.includes("#112233"));
  assert.equal((await api("/api/brand?client=volttech", { token: o })).json.name, "Nexus Digital Agency", "brand is per client");
});

test("predictions and team", async () => {
  const o = await login(OWNER), c = await login(CLIENT); const p = await api("/api/predictions?client=ecoshop", { token: o });
  assert.equal(p.status, 200); for (const k of ["clicks", "conversions", "revenue"]) { assert.equal(p.json[k].points.length, 90); assert.ok(p.json[k].method); }
  assert.equal((await api("/api/predictions?client=ecoshop&channels=bogus", { token: o })).status, 400);
  assert.equal((await api("/api/team?client=ecoshop", { token: o })).json.length, 3); assert.equal((await api("/api/team?client=ecoshop", { token: c })).status, 403);
  assert.ok(!JSON.stringify((await api("/api/team?client=ecoshop", { token: o })).json).match(/hash|salt|password/i));
});

test("transport hardening: bad JSON, array body, oversize body, bad URL, unknown routes, headers", async () => {
  const raw = (path: string, body: string) => new Promise<{ status: number }>((resolve, reject) => { const r = request(base + path, { method: "POST", headers: { "content-type": "application/json" } }, (res) => { res.resume(); res.on("end", () => resolve({ status: res.statusCode ?? 0 })); }); r.on("error", reject); r.end(body); });
  assert.equal((await raw("/api/auth/login", "{nope")).status, 400); assert.equal((await raw("/api/auth/login", "[1]")).status, 400);
  assert.equal((await raw("/api/auth/login", JSON.stringify({ email: "a", password: "b".repeat(2_000_000) }))).status, 413);
  assert.equal((await api("/api/health")).status, 200, "healthy after an oversize body");
  assert.equal((await api("/%E0%A4%A")).status, 400); assert.equal((await api("/api/nothing", { token: await login(OWNER) })).status, 404); assert.equal((await api("/index.html")).status, 404); assert.equal((await api("/../package.json")).status, 404);
  const h = await api("/api/health"); assert.equal(h.headers.get("x-content-type-options"), "nosniff"); assert.match(h.headers.get("content-security-policy")!, /default-src 'self'/); assert.equal(h.headers.get("cache-control"), "no-store");
  assert.equal((await api("/api/dashboard?client=ecoshop", { token: await login(OWNER), method: "DELETE" })).status, 404);
});

test("concurrent decisions never corrupt state and exactly one wins", async () => {
  const o = await login(OWNER); const cal = await api("/api/content/calendar?client=volttech", { token: o, body: { brief: BRIEF, start: "2026-12-01", days: 7 } }); const id = cal.json[0].id;
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => api(`/api/content/${id}/decision?client=volttech`, { token: o, body: { decision: i % 2 ? "approved" : "rejected" } })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1); assert.equal(rs.filter((r) => r.status === 409).length, 7);
  const par = await Promise.all(Array.from({ length: 5 }, () => api("/api/content/calendar?client=luxhome", { token: o, body: { brief: BRIEF, start: "2026-12-01", days: 7 } })));
  const ids = (await api("/api/content/calendar?client=luxhome", { token: o })).json.map((x: any) => x.id); assert.equal(new Set(ids).size, ids.length, "ids unique"); assert.ok(par.every((r) => r.status === 201));
});

test("state persists across a restart, and a corrupt state file starts clean", async () => {
  const d2 = mkdtempSync(join(tmpdir(), "aimo2-")); const mk = async (secret: string) => { const s = createApp({ dataDir: d2, sessionSecret: secret, webDir: join(d2, "none") }); await new Promise<void>((r) => s.listen(0, "127.0.0.1", r)); return { s, url: `http://127.0.0.1:${(s.address() as { port: number }).port}` }; };
  const call = async (url: string, path: string, token?: string, body?: unknown) => { const r = await fetch(url + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => undefined) }; };
  try {
    let a = await mk("k1"); let tok = (await call(a.url, "/api/auth/login", undefined, { email: OWNER, password: DEMO_PASSWORD })).json.token;
    assert.equal((await call(a.url, "/api/content/calendar?client=ecoshop", tok, { brief: BRIEF, start: "2026-12-01", days: 7 })).status, 201); await call(a.url, "/api/brand?client=ecoshop", tok, { name: "Persist Co", color: "#445566" });
    await new Promise((r) => a.s.close(r));
    a = await mk("k1"); tok = (await call(a.url, "/api/auth/login", undefined, { email: OWNER, password: DEMO_PASSWORD })).json.token;
    assert.ok((await call(a.url, "/api/content/calendar?client=ecoshop", tok)).json.length > 0); assert.equal((await call(a.url, "/api/brand?client=ecoshop", tok)).json.name, "Persist Co");
    await new Promise((r) => a.s.close(r)); writeFileSync(join(d2, "state.json"), "{not json");
    a = await mk("k2"); tok = (await call(a.url, "/api/auth/login", undefined, { email: OWNER, password: DEMO_PASSWORD })).json.token;
    assert.equal((await call(a.url, "/api/content/calendar?client=ecoshop", tok)).json.length, 0); assert.equal((await call(a.url, "/api/content/calendar?client=ecoshop", tok, { brief: BRIEF, start: "2026-12-01", days: 7 })).status, 201);
    await new Promise((r) => a.s.close(r));
  } finally { rmSync(d2, { recursive: true, force: true }); }
});
