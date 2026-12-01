import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { AS_OF, CHANNELS, CLIENTS, INTEGRATIONS, clientById } from "../domain/data.js";
import { buildCalendar, generate, validateBrief } from "../domain/content.js";
import { forecast } from "../domain/forecast.js";
import { insights } from "../domain/insights.js";
import { RANGES, channelTable, combined, connectedChannels, kpis, parseChannels, sum } from "../domain/metrics.js";
import { FORMATS, STYLES, buildReport, render, validateBrand, type Format, type Style } from "../domain/reports.js";
import { auditHtml, clusterKeywords, overview as seoOverview, roadmap } from "../domain/seo.js";
import type { Client, IntegrationId } from "../domain/types.js";
import { LoginLimiter, Tokens, checkPassword, listUsers, type User } from "./auth.js";
import { Store } from "./store.js";

export interface AppOptions { dataDir: string; sessionSecret?: string; webDir?: string; now?: () => number }
const MAX_BODY = 1_200_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const STATIC: Record<string, [string, string]> = { "/": ["index.html", "text/html; charset=utf-8"], "/index.html": ["index.html", "text/html; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/style.css": ["style.css", "text/css; charset=utf-8"] };
const HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'" };
class HttpError extends Error { constructor(public status: number, msg: string, public extra: Record<string, unknown> = {}) { super(msg); } }
const SCOPED = /^\/api\/(dashboard|integrations|seo|content|report|predictions|team|activity|brand)(\/|$)/;

export function createApp(opt: AppOptions): Server {
  const store = new Store(opt.dataDir, opt.now); const tokens = new Tokens(opt.sessionSecret ? Buffer.from(opt.sessionSecret) : randomBytes(32), undefined, opt.now); const limiter = new LoginLimiter(opt.now);
  const webDir = opt.webDir ?? join(HERE, "..", "..", "web");
  const send = (res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...HEADERS, ...extra }); res.end(JSON.stringify(body)); };
  const readBody = (req: IncomingMessage): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => { size += c.length; if (size > MAX_BODY) over = true; else chunks.push(c); });
    req.on("end", () => { if (over) return reject(new HttpError(413, "request body is too large")); if (!chunks.length) return resolve({}); try { const v = JSON.parse(Buffer.concat(chunks).toString("utf8")); if (!v || typeof v !== "object" || Array.isArray(v)) throw 0; resolve(v as Record<string, unknown>); } catch { reject(new HttpError(400, "body must be a JSON object")); } });
    req.on("error", () => reject(new HttpError(400, "could not read request body")));
  });
  const can = (u: User, id: string) => u.clients === "*" || u.clients.includes(id);
  const clientSummary = (c: Client) => { const live = connectedChannels(c); const k = kpis(c, 30, live); return { id: c.id, name: c.name, industry: c.industry, currency: c.currency, domain: c.domain, connected: live.length, channels: CHANNELS.length, revenue30: k.totals.revenue, roas30: k.totals.roas, revenueChange: k.change.revenue }; };

  async function route(req: IncomingMessage, res: ServerResponse, url: URL) {
    const m = req.method ?? "GET", path = url.pathname;
    if (!path.startsWith("/api/")) { const f = STATIC[path]; if (!f || m !== "GET") throw new HttpError(404, "not found"); const file = join(webDir, f[0]); if (!existsSync(file)) throw new HttpError(404, "web build missing: run npm run build"); res.writeHead(200, { "content-type": f[1], "cache-control": "no-cache", ...HEADERS }); res.end(readFileSync(file)); return; }
    const body = m === "POST" ? await readBody(req) : {}; // parse before any read-modify-write on state
    if (path === "/api/health" && m === "GET") return send(res, 200, { ok: true, asOf: AS_OF });
    if (path === "/api/overview" && m === "GET") return send(res, 200, { clients: CLIENTS.length, channels: CHANNELS.length, integrations: INTEGRATIONS.length, modules: 3 });
    if (path === "/api/auth/login" && m === "POST") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "", password = typeof body.password === "string" ? body.password : "";
      if (!email || !password || email.length > 200 || password.length > 200) throw new HttpError(400, "email and password are required");
      const wait = limiter.retryAfter(email); if (wait) throw new HttpError(429, `too many failed attempts; try again in ${Math.ceil(wait / 60)} minute(s)`, { retryAfter: wait });
      const user = checkPassword(email, password); if (!user) { limiter.fail(email); throw new HttpError(401, "email or password is incorrect"); }
      limiter.ok(email); return send(res, 200, { token: tokens.issue(user.email), user });
    }
    const auth = req.headers.authorization ?? ""; const user = tokens.verify(auth.startsWith("Bearer ") ? auth.slice(7) : undefined); if (!user) throw new HttpError(401, "sign in required");
    if (path === "/api/me" && m === "GET") return send(res, 200, user);
    if (path === "/api/clients" && m === "GET") return send(res, 200, CLIENTS.filter((c) => can(user, c.id)).map(clientSummary));
    if (!SCOPED.test(path)) throw new HttpError(404, "not found");
    const client = clientById(url.searchParams.get("client") ?? ""); if (!client) throw new HttpError(400, "choose a client (client=...)");
    if (!can(user, client.id)) throw new HttpError(403, "you do not have access to this client");
    const staff = () => { if (user.role === "client") throw new HttpError(403, "your role is read-only for this action"); };
    const rangeOf = () => { const r = Number(url.searchParams.get("range") ?? 30); if (!RANGES.includes(r as (typeof RANGES)[number])) throw new HttpError(400, `range must be one of ${RANGES.join(", ")}`); return r; };
    const channelsOf = () => { const c = parseChannels(url.searchParams.get("channels"), client); if (!c) throw new HttpError(400, "unknown channel"); return c; };

    if (path === "/api/dashboard" && m === "GET") {
      const range = rangeOf(), channels = channelsOf(); const days = combined(client, channels).slice(-range);
      const mix = channelTable(client, range).filter((c) => channels.includes(c.id)).map((c) => ({ id: c.id, name: c.name, revenue: c.totals.revenue, conversions: c.totals.conversions }));
      return send(res, 200, { client: clientSummary(client), range, channels, ...kpis(client, range, channels), channelTable: channelTable(client, range), trend: days, mix, insights: insights(client, range), hasData: channels.length > 0 });
    }
    if (path === "/api/integrations" && m === "GET") return send(res, 200, INTEGRATIONS.map((i) => ({ ...i, status: client.integrations[i.id], lastSync: store.syncedAt(client.id, i.id) ?? null, sample: true })));
    let mm = /^\/api\/integrations\/([a-z0-9_]+)\/sync$/.exec(path);
    if (mm && m === "POST") { staff(); const i = INTEGRATIONS.find((x) => x.id === mm![1]); if (!i) throw new HttpError(404, "unknown integration"); if (client.integrations[i.id as IntegrationId] !== "connected") throw new HttpError(409, `${i.name} is not connected for this client`); store.markSynced(client.id, i.id, user.name); return send(res, 200, { id: i.id, lastSync: store.syncedAt(client.id, i.id) }); }

    if (path === "/api/seo/overview" && m === "GET") return send(res, 200, seoOverview(client));
    if (path === "/api/seo/roadmap" && m === "GET") return send(res, 200, roadmap(client));
    if (path === "/api/seo/audit" && m === "POST") { staff(); try { return send(res, 200, auditHtml(body.html as string)); } catch (e) { throw new HttpError(400, (e as Error).message); } }
    if (path === "/api/seo/cluster" && m === "POST") { staff(); try { return send(res, 200, clusterKeywords(body.keywords)); } catch (e) { throw new HttpError(400, (e as Error).message); } }

    if (path === "/api/content/generate" && m === "POST") { staff(); try { return send(res, 200, generate(validateBrief(body.brief))); } catch (e) { throw new HttpError(400, (e as Error).message); } }
    if (path === "/api/content/calendar" && m === "POST") {
      staff(); let items; try { items = buildCalendar(validateBrief(body.brief), body.start, body.days); } catch (e) { throw new HttpError(400, (e as Error).message); }
      if (!items.length) throw new HttpError(400, "the chosen platforms have no posting days in that window");
      try { return send(res, 201, store.addItems(client.id, items, user.name)); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    if (path === "/api/content/calendar" && m === "GET") return send(res, 200, store.calendar(client.id).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)));
    if (path === "/api/content/clear" && m === "POST") { staff(); store.clearCalendar(client.id, user.name); return send(res, 200, { ok: true }); }
    mm = /^\/api\/content\/(p\d{1,9})\/decision$/.exec(path);
    if (mm && m === "POST") {
      const d = body.decision; if (d !== "approved" && d !== "rejected") throw new HttpError(400, "decision must be approved or rejected");
      const it = store.calendar(client.id).find((x) => x.id === mm![1]); if (!it) throw new HttpError(404, "post not found"); if (it.status !== "pending") throw new HttpError(409, `this post is already ${it.status}`);
      return send(res, 200, store.decide(client.id, it.id, d, user.name));
    }

    if (path === "/api/predictions" && m === "GET") { const ch = channelsOf(); return send(res, 200, { clicks: forecast(client, ch, "clicks"), conversions: forecast(client, ch, "conversions"), revenue: forecast(client, ch, "revenue") }); }
    if (path === "/api/report" && m === "GET") {
      const range = rangeOf(), channels = channelsOf(); const style = (url.searchParams.get("style") ?? "executive") as Style, format = (url.searchParams.get("format") ?? "json") as Format;
      if (!STYLES.includes(style)) throw new HttpError(400, "style must be executive or detailed"); if (!FORMATS.includes(format)) throw new HttpError(400, "format must be json, md, html or csv");
      const rep = buildReport(client, range, channels, style, store.brand(client.id)); if (format === "json") return send(res, 200, rep);
      const out = render(rep, format); res.writeHead(200, { "content-type": out.type, "content-disposition": `attachment; filename="${client.id}-report-${range}d.${out.ext}"`, "cache-control": "no-store", ...HEADERS }); res.end(out.body); return;
    }
    if (path === "/api/team" && m === "GET") { staff(); return send(res, 200, listUsers().filter((u) => u.clients === "*" || u.clients.includes(client.id)).map((u) => ({ name: u.name, email: u.email, role: u.role, access: u.clients === "*" ? "all clients" : "this client" }))); }
    if (path === "/api/activity" && m === "GET") return send(res, 200, store.activity(client.id));
    if (path === "/api/brand" && m === "GET") return send(res, 200, store.brand(client.id));
    if (path === "/api/brand" && m === "POST") { if (user.role !== "owner") throw new HttpError(403, "only the owner can change branding"); try { const b = validateBrand(body); store.setBrand(client.id, b, user.name); return send(res, 200, b); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, (e as Error).message); } }
    throw new HttpError(404, "not found");
  }

  return createServer((req, res) => {
    let url: URL; try { url = new URL(req.url ?? "/", "http://x"); decodeURIComponent(url.pathname); } catch { req.resume(); return send(res, 400, { error: "malformed URL" }); }
    route(req, res, url).catch((e) => { if (res.headersSent) return; if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...e.extra }, e.status === 429 ? { "retry-after": String(e.extra.retryAfter ?? 60) } : {}); console.error(e); send(res, 500, { error: "internal error" }); });
  });
}
