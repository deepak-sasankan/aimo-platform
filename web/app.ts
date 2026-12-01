import type { Role } from "../src/domain/types.js";

interface User { email: string; name: string; role: Role }
interface Cl { id: string; name: string; industry: string; currency: string; domain: string; connected: number; channels: number; revenue30: number; roas30: number; revenueChange: number | null }
type Screen = "intro" | "login" | "clients" | "app";
type Page = "dashboard" | "seo" | "content" | "integrations" | "reports" | "predictions" | "team";
const PAGES: [Page, string][] = [["dashboard", "Dashboard"], ["seo", "SEO"], ["content", "Content"], ["integrations", "Integrations"], ["reports", "Reports"], ["predictions", "Predictions"], ["team", "Team"]];
const PLATFORMS = ["instagram", "linkedin", "x", "facebook", "tiktok"], VOICES = ["professional", "friendly", "inspiring", "bold"], GOALS = ["awareness", "leads", "launch", "engagement"], CAMPAIGNS = ["product launch", "brand awareness", "lead generation", "seasonal offer", "thought leadership"];

let screen: Screen = "intro", page: Page = "dashboard", token = "", user: User | null = null, cl: Cl | null = null, clients: Cl[] = [];
let loginError = "", pageError = "", busy = false, range = 30, chans: string[] | null = null, renderSeq = 0;
let draft: any[] | null = null, auditRes: any = null, clusterRes: any = null, slides: { i: number; rep: any } | null = null;
const form = { campaign: "product launch", platforms: ["linkedin", "x"], topic: "", audience: "", voice: "friendly", goal: "leads", start: "2026-12-01", days: "14" };
const root = document.getElementById("root")!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const store = { get: (k: string) => { try { return sessionStorage.getItem(k) ?? ""; } catch { return ""; } }, set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* storage unavailable */ } } };
const staff = () => user?.role === "owner" || user?.role === "analyst";

class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  const sep = path.includes("?") ? "&" : "?"; const scoped = cl && /^\/api\/(dashboard|integrations|seo|content|report|predictions|team|activity|brand)/.test(path) && !path.includes("client=");
  const res = await fetch(scoped ? `${path}${sep}client=${cl!.id}` : path, { method: method ?? (body === undefined ? "GET" : "POST"), headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) { let msg = `request failed (${res.status})`; try { msg = (await res.json()).error ?? msg; } catch { /* non-JSON error */ } if (res.status === 401 && token) signOut("Your session expired. Sign in again."); throw new ApiError(res.status, msg); }
  return res.headers.get("content-type")?.includes("json") ? res.json() : (res as any);
}
function toast(m: string) { const t = document.getElementById("toast")!; t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2200); }
const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const money = (n: number, c = cl?.currency ?? "USD") => new Intl.NumberFormat("en", { style: "currency", currency: c, notation: Math.abs(n) >= 1e6 ? "compact" : "standard", maximumFractionDigits: Math.abs(n) >= 1e6 ? 2 : 0 }).format(n);
const num = (n: number) => new Intl.NumberFormat("en", { notation: n >= 1e6 ? "compact" : "standard", maximumFractionDigits: n >= 1e6 ? 2 : 0 }).format(n);
const chg = (n: number | null | undefined, goodUp = true) => n == null ? `<span>no prior data</span>` : `<span class="${(n >= 0) === goodUp ? "up" : "down"}">${n >= 0 ? "▲" : "▼"} ${Math.abs(n)}% vs previous</span>`;
const table = (head: string[], rows: string[][]) => `<div class="tablewrap"><table><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const pill = (t: string, k: "good" | "bad" | "mid" | "mute") => `<span class="pill ${k}">${esc(t)}</span>`;

function signOut(msg = "") { token = ""; user = null; cl = null; store.set("token", ""); store.set("client", ""); loginError = msg; screen = "login"; slides = null; render(); }

function lineChart(series: { points: { date: string; value: number }[]; color: string; at?: number; band?: { lo: number; hi: number }[] }[], label: string) {
  const W = 560, H = 170, p = 30; const all = series.flatMap((s) => s.points.map((x) => x.value).concat(s.band?.flatMap((b) => [b.lo, b.hi]) ?? [])); if (!all.length) return "";
  const min = Math.min(0, ...all), max = Math.max(...all, 1); const n = Math.max(...series.map((s) => (s.at ?? 0) + s.points.length)); const X = (i: number) => p + (i * (W - p * 2)) / Math.max(1, n - 1), Y = (v: number) => H - p - ((v - min) / Math.max(1, max - min)) * (H - p * 2);
  const first = series[0].points[0]?.date ?? "", last = series.map((s) => s.points.at(-1)?.date ?? "").sort().at(-1) ?? "";
  const parts = series.map((s) => { const off = s.at ?? 0; const pts = s.points.map((q, i) => `${X(i + off).toFixed(1)},${Y(q.value).toFixed(1)}`).join(" ");
    const band = s.band ? `<polygon fill="${s.color}" fill-opacity=".15" points="${s.band.map((b, i) => `${X(i + off).toFixed(1)},${Y(b.hi).toFixed(1)}`).join(" ")} ${s.band.map((b, i) => `${X(s.band!.length - 1 - i + off).toFixed(1)},${Y(s.band![s.band!.length - 1 - i].lo).toFixed(1)}`).join(" ")}"/>` : "";
    return `${band}<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts}"/>`; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><line x1="${p}" y1="${H - p}" x2="${W - p}" y2="${H - p}" stroke="#222849"/>${parts}<text x="${p}" y="${H - 8}">${esc(first)}</text><text x="${W - p}" y="${H - 8}" text-anchor="end">${esc(last)}</text><text x="${p}" y="14">${esc(num(max))}</text></svg>`;
}

// ------------------------------------------------------------------ screens
function viewIntro(o: { clients: number; channels: number; integrations: number } | null) {
  return `<div class="center intro"><div><span class="logo">AI</span><div class="eyebrow">Prototype · sample data</div><h1>Marketing intelligence for <em>agencies</em></h1>
  <p>A working prototype of an AI-assisted marketing platform: cross-channel analytics with explained insights, SEO tooling, a content calendar with client approvals, forecasts and white-label reports. Everything runs on generated sample data and rule-based analysis; there is no language model and nothing is published to real networks.</p>
  <div class="facts" aria-label="Sample data size"><div><b class="mono">${o?.clients ?? 0}</b><span>Sample clients</span></div><div><b class="mono">${o?.channels ?? 0}</b><span>Channels</span></div><div><b class="mono">${o?.integrations ?? 0}</b><span>Mock connectors</span></div></div>
  <button class="btn primary" data-act="to-login">Sign in →</button></div></div>`;
}
function viewLogin() {
  return `<div class="center"><form class="card login" id="login" novalidate><div><span class="logo">AI</span></div><h2>Sign in to AIMO</h2><small>Demo accounts only. No real data is stored.</small>
  <label for="email">Email address</label><input id="email" type="email" autocomplete="username" required maxlength="200"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required maxlength="200">
  <div class="err" id="lerr" role="alert">${esc(loginError)}</div><button class="btn primary" id="lgo" type="submit" ${busy ? "disabled" : ""}>${busy ? "Signing in…" : "Sign in"}</button>
  <div class="demo"><button type="button" class="btn small" data-act="demo" data-e="j.dawson@nexus.example">Agency owner</button><button type="button" class="btn small" data-act="demo" data-e="s.rajan@nexus.example">Analyst</button><button type="button" class="btn small" data-act="demo" data-e="n.ecoshop@ecoshop.example">Client</button></div>
  <small class="fine">Demo password: demo-password</small></form></div>`;
}
function viewClients() {
  return `<div class="center"><div><h2>Select a client</h2><p class="sub">${esc(user?.name)} can open ${clients.length} sample client account${clients.length === 1 ? "" : "s"}.</p><div class="wsgrid">${clients.map((c) => `<button class="ws" data-act="pick" data-id="${esc(c.id)}"><b>${esc(c.name)}</b><small>${esc(c.industry)} · ${esc(c.domain)}</small><div class="nums"><span>${esc(money(c.revenue30, c.currency))} revenue (30d)</span><span>ROAS ${c.roas30}x</span><span>${c.connected}/${c.channels} channels live</span></div></button>`).join("")}</div>
  <button class="btn small" data-act="signout">Sign out</button></div></div>`;
}
function shell(inner: string) {
  return `<header class="top"><span class="logo">AI</span><b>AIMO<em> Platform</em></b><span class="chip">Prototype</span><span class="chip">${esc(cl?.name)}</span><span class="sp"></span><button class="btn small" data-act="switch">Switch client</button><span class="avatar" title="${esc(user?.name)}">${esc(initials(user?.name ?? "?"))}</span><span>${esc(user?.name)} <span class="chip">${esc(user?.role)}</span></span><button class="btn small" data-act="signout">Sign out</button></header>
  <div class="shell"><nav class="side" aria-label="Main">${PAGES.filter((p) => p[0] !== "team" || staff()).map((p) => `<button class="nav" data-act="nav" data-p="${p[0]}" ${page === p[0] ? 'aria-current="page"' : ""}>${p[1]}</button>`).join("")}</nav>
  <main id="main" tabindex="-1">${pageError ? `<div class="err" role="alert">${esc(pageError)}</div>` : ""}${inner}</main></div>${slides ? viewSlides() : ""}`;
}

async function pDashboard() {
  const sel = chans ? `&channels=${chans.join(",")}` : ""; const d = await api(`/api/dashboard?range=${range}${sel}`); if (!chans) chans = d.channels;
  const k = d.totals, c = d.change, live = d.channelTable.filter((x: any) => x.connected);
  const tile = (l: string, v: string, ch: number | null | undefined, up = true) => `<div class="card kpi"><small>${l}</small><b>${v}</b>${chg(ch, up)}</div>`;
  return `<h1>Dashboard</h1><p class="sub">${esc(cl!.name)} · sample data to ${esc(d.trend.at(-1)?.date ?? "")}</p>
  <div class="toolbar"><div><label for="range">Range</label><select id="range" data-act="range">${[7, 30, 60, 90].map((r) => `<option value="${r}" ${r === range ? "selected" : ""}>Last ${r} days</option>`).join("")}</select></div>
  <fieldset class="checks" aria-label="Channels"><legend class="chip">Channels</legend>${live.map((x: any) => `<label><input type="checkbox" data-act="chan" value="${x.id}" ${chans!.includes(x.id) ? "checked" : ""}>${esc(x.name)}</label>`).join("")}</fieldset></div>
  ${d.hasData ? `<div class="kpis">${tile("Revenue", money(k.revenue), c.revenue)}${tile("Ad spend", money(k.spend), c.spend, false)}${tile("ROAS", k.roas + "x", c.roas)}${tile("Conversions", num(k.conversions), c.conversions)}${tile("Clicks", num(k.clicks), c.clicks)}${tile("Conv. rate", k.cvr + "%", d.previous.cvr ? Math.round(((k.cvr - d.previous.cvr) / d.previous.cvr) * 10000) / 100 : null)}</div>
  <div class="cols"><div class="card"><h2>Revenue per day</h2>${lineChart([{ points: d.trend.map((t: any) => ({ date: t.date, value: t.revenue })), color: "#7c83ff" }], `Daily revenue over the last ${range} days`)}</div>
  <div class="card"><h2>Funnel</h2>${[["Impressions", k.impressions], ["Clicks", k.clicks], ["Conversions", k.conversions]].map(([l, v]) => `<div>${l}: <b class="mono">${num(v as number)}</b><progress max="${k.impressions || 1}" value="${v}" aria-label="${l}"></progress></div>`).join("")}</div></div>
  <div class="card"><h2>Channel performance</h2>${table(["Channel", "Revenue", "Spend", "ROAS", "Conversions", "CVR"], d.channelTable.filter((x: any) => chans!.includes(x.id)).map((x: any) => [esc(x.name), esc(money(x.totals.revenue)), x.paid ? esc(money(x.totals.spend)) : "-", x.paid ? x.totals.roas + "x" : "-", num(x.totals.conversions), x.totals.cvr + "%"]))}</div>
  <div class="card"><h2>What changed and what to do</h2>${d.insights.length ? d.insights.map((i: any) => `<div class="insight ${i.kind}"><b>${esc(i.title)}</b><small>${esc(i.change)}. ${esc(i.cause)}</small><small>Action: ${esc(i.action)}</small><small>${esc(i.outcome)}</small></div>`).join("") : "<p>No significant changes in this window.</p>"}<p class="note">Insights are rule-based comparisons of this window with the one before it. Outcome figures are estimates that assume returns stay constant.</p></div>`
    : `<div class="card"><p>No channels are selected or connected for this client. ${staff() ? "Open Integrations to see which connectors are set up." : ""}</p></div>`}`;
}
async function pSeo() {
  const o = await api("/api/seo/overview"), rm = await api("/api/seo/roadmap");
  return `<h1>SEO</h1><p class="sub">Sample audit data for ${esc(cl!.domain)}. The HTML audit and clustering tools below run on whatever you paste.</p>
  <div class="kpis"><div class="card kpi"><small>Health score</small><b>${o.healthScore}</b></div><div class="card kpi"><small>Keywords tracked</small><b>${o.keywordsTracked}</b></div><div class="card kpi"><small>Issue types</small><b>${o.issueTypes}</b></div><div class="card kpi"><small>Pages affected</small><b>${o.affectedPages}</b></div></div>
  <div class="card"><h2>Technical issues</h2>${table(["Severity", "Issue", "Detail", "Pages"], o.issues.map((i: any) => [pill(i.severity, i.severity === "critical" ? "bad" : i.severity === "high" ? "mid" : "mute"), esc(i.title), esc(i.detail), String(i.pages)]))}</div>
  <div class="card"><h2>Keyword opportunities</h2>${table(["Keyword", "Intent", "Rank", "Move", "Volume", "Difficulty", "Potential clicks"], o.keywords.slice().sort((a: any, b: any) => b.priority - a.priority).map((k: any) => [esc(k.kw), esc(k.intent), String(k.rank), k.movement === 0 ? "-" : `<span class="${k.movement > 0 ? "up" : "down"}">${k.movement > 0 ? "▲" : "▼"} ${Math.abs(k.movement)}</span>`, num(k.volume), String(k.difficulty), num(k.potentialClicks)]))}<p class="note">Potential clicks use a generic CTR curve; reaching rank 3 is an estimate, not a promise.</p></div>
  ${staff() ? `<div class="row"><form class="card" id="audit"><h2>On-page audit</h2><label for="html">Paste page HTML</label><textarea id="html" maxlength="500000" placeholder="&lt;html&gt;…"></textarea><div class="err" id="aerr" role="alert"></div><button class="btn primary" type="submit">Audit page</button>${auditRes ? `<p>Score: <b class="mono">${auditRes.score}</b> / 100</p>${table(["Check", "Result"], auditRes.checks.map((c: any) => [esc(c.id), `${pill(c.status, c.status === "pass" ? "good" : c.status === "warn" ? "mid" : "bad")} ${esc(c.message)}`]))}` : ""}</form>
  <form class="card" id="cluster"><h2>Keyword clustering</h2><label for="kws">One keyword per line</label><textarea id="kws" placeholder="running shoes&#10;best running shoes&#10;yoga mat"></textarea><div class="err" id="kerr" role="alert"></div><button class="btn primary" type="submit">Cluster keywords</button>${clusterRes ? table(["Cluster", "Intent", "Keywords"], clusterRes.map((c: any) => [esc(c.name), esc(c.intent), esc(c.keywords.join(", "))])) : ""}</form></div>` : ""}
  <div class="card"><h2>90-day roadmap</h2>${rm.map((ph: any) => `<h2>${esc(ph.phase)}</h2><ul>${ph.tasks.map((a: string) => `<li>${esc(a)}</li>`).join("")}</ul>`).join("")}</div>`;
}
const statusPill = (s: string) => pill(s, s === "approved" ? "good" : s === "rejected" ? "bad" : "mid");
async function pContent() {
  const cal = await api("/api/content/calendar"), act = await api("/api/activity");
  const brief = staff() ? `<form class="card" id="brief" novalidate><h2>Campaign brief</h2><div class="row"><div><label for="campaign">Campaign</label><select id="campaign">${CAMPAIGNS.map((c) => `<option ${c === form.campaign ? "selected" : ""}>${c}</option>`).join("")}</select></div><div><label for="topic">Topic</label><input id="topic" maxlength="120" value="${esc(form.topic)}" placeholder="e.g. Reusable steel bottles"></div></div>
  <div class="row"><div><label for="audience">Audience</label><input id="audience" maxlength="120" value="${esc(form.audience)}" placeholder="e.g. urban runners"></div><div class="row"><div><label for="voice">Voice</label><select id="voice">${VOICES.map((v) => `<option ${v === form.voice ? "selected" : ""}>${v}</option>`).join("")}</select></div><div><label for="goal">Goal</label><select id="goal">${GOALS.map((v) => `<option ${v === form.goal ? "selected" : ""}>${v}</option>`).join("")}</select></div></div></div>
  <fieldset class="checks" aria-label="Platforms"><legend class="chip">Platforms</legend>${PLATFORMS.map((p) => `<label><input type="checkbox" name="plat" value="${p}" ${form.platforms.includes(p) ? "checked" : ""}>${p}</label>`).join("")}</fieldset>
  <div class="row"><div><label for="start">Calendar start</label><input id="start" type="date" value="${esc(form.start)}"></div><div><label for="days">Days (7 to 30)</label><input id="days" type="number" min="7" max="30" value="${esc(form.days)}"></div></div>
  <div class="err" id="berr" role="alert"></div><div class="toolbar"><button class="btn" type="submit" data-act="gen">Preview posts</button><button class="btn primary" type="submit" data-act="cal">Build calendar for approval</button></div></form>` : "";
  const drafts = draft ? `<div class="card"><h2>Preview</h2><div class="grid3">${draft.map((p) => `<div class="post"><header><b>${esc(p.platform)}</b><span>${p.characters}/${p.limit} characters</span><span>score ${p.score}</span></header>${esc(p.text)}${p.notes.length ? `<small class="warn">${esc(p.notes.join(" "))}</small>` : ""}</div>`).join("")}</div><p class="note">Templates fill the brief into proven structures. No language model is involved, and nothing is posted anywhere.</p></div>` : "";
  const pending = cal.filter((c: any) => c.status === "pending").length;
  const list = `<div class="card"><h2>Content calendar</h2><p class="sub">${cal.length} post${cal.length === 1 ? "" : "s"} · ${pending} awaiting approval ${staff() && cal.length ? `<button class="btn small bad" data-act="clear">Clear calendar</button>` : ""}</p>${cal.length ? `<ul class="cal">${cal.map((c: any) => `<li><div class="when">${esc(c.date)} ${esc(c.time)}<br>${esc(c.platform)} · ${esc(c.pillar)}</div><div>${esc(c.text)}</div><div>${statusPill(c.status)}${c.status === "pending" ? `<br><button class="btn small good" data-act="decide" data-id="${esc(c.id)}" data-d="approved">Approve</button> <button class="btn small bad" data-act="decide" data-id="${esc(c.id)}" data-d="rejected">Reject</button>` : c.decidedBy ? `<br><small>by ${esc(c.decidedBy)}</small>` : ""}</div></li>`).join("")}</ul>` : "<p>No posts yet. Build a calendar from a brief to start the approval flow.</p>"}</div>`;
  return `<h1>Content</h1><p class="sub">Draft, schedule and approve posts. Approvals are recorded; nothing is published to a real network.</p>${brief}${drafts}${list}<div class="card"><h2>Recent activity</h2><ul class="logs">${act.slice(0, 8).map((a: any) => `<li>${esc(a.text)} <small>· ${esc(a.who)}</small></li>`).join("") || "<li>No activity yet.</li>"}</ul></div>`;
}
async function pIntegrations() {
  const l = await api("/api/integrations");
  return `<h1>Integrations</h1><p class="sub">Mock connectors that demonstrate the data model. No real accounts are linked.</p><div class="grid3">${l.map((i: any) => `<div class="card"><b>${esc(i.name)}</b><br><small>${esc(i.kind)}</small><p>${pill(i.status.replace("_", " "), i.status === "connected" ? "good" : i.status === "connecting" ? "mid" : "mute")}</p><small>${i.lastSync ? "Last sync " + esc(i.lastSync.slice(0, 16).replace("T", " ")) + " UTC" : "Not synced in this session"}</small>${staff() && i.status === "connected" ? `<p><button class="btn small" data-act="sync" data-id="${esc(i.id)}">Sync now</button></p>` : ""}</div>`).join("")}</div>`;
}
async function pReports() {
  const br = await api("/api/brand");
  return `<h1>Reports</h1><p class="sub">White-label performance reports for ${esc(cl!.name)}.</p>
  <div class="card"><div class="toolbar"><div><label for="rrange">Range</label><select id="rrange">${[7, 30, 60, 90].map((r) => `<option value="${r}" ${r === range ? "selected" : ""}>Last ${r} days</option>`).join("")}</select></div><div><label for="rstyle">Style</label><select id="rstyle"><option value="executive">Executive</option><option value="detailed">Detailed</option></select></div></div>
  <div class="toolbar"><button class="btn primary" data-act="present">Present as slides</button>${["html", "md", "csv", "json"].map((f) => `<button class="btn" data-act="report" data-f="${f}">Download ${f.toUpperCase()}</button>`).join("")}</div></div>
  <div class="card"><h2>Branding <span class="swatch" data-color="${esc(br.color)}"></span> ${esc(br.name)}</h2>${user?.role === "owner" ? `<form id="brand"><div class="row"><div><label for="bn">Report name</label><input id="bn" maxlength="60" value="${esc(br.name)}"></div><div><label for="bc">Accent colour (#RRGGBB)</label><input id="bc" maxlength="7" value="${esc(br.color)}"></div></div><div class="err" id="bnerr" role="alert"></div><button class="btn primary" type="submit">Save branding</button></form>` : `<p class="sub">Only the agency owner can change branding.</p>`}</div>`;
}
async function pPredictions() {
  const p = await api(`/api/predictions${chans ? `?channels=${chans.join(",")}` : ""}`);
  const card = (k: string, t: string, fmt: (n: number) => string) => { const f = p[k]; const hist = f.history.slice(-60); return `<div class="card"><h2>${t}</h2>${lineChart([{ points: hist, color: "#8d93b5" }, { points: f.points.map((x: any) => ({ date: x.date, value: x.value })), color: "#7c83ff", at: hist.length, band: f.points.map((x: any) => ({ lo: x.lo, hi: x.hi })) }], `${t}: last 60 days and 90-day forecast with 90% band`)}<p>Next 90 days: <b class="mono">${esc(fmt(f.total))}</b> ${f.vsRecentPct == null ? "" : `<span class="${f.vsRecentPct >= 0 ? "up" : "down"}">${f.vsRecentPct >= 0 ? "▲" : "▼"} ${Math.abs(f.vsRecentPct)}% vs the last 90 days</span>`}</p><small>Fit quality: ${esc(f.quality)} (R² ${f.r2})</small></div>`; };
  return `<h1>Predictions</h1><p class="sub">A linear trend fitted to 90 days of sample data, with a 90% prediction band.</p><div class="row">${card("revenue", "Revenue", (n) => money(n))}${card("conversions", "Conversions", num)}</div><div class="row">${card("clicks", "Clicks", num)}<div class="card"><h2>How to read this</h2><p class="note">${esc(p.revenue.method)}</p><p class="note">Seasonality, promotions and budget changes are not modelled, so treat the band as a rough guide.</p></div></div>`;
}
async function pTeam() {
  const t = await api("/api/team"), act = await api("/api/activity");
  return `<h1>Team</h1><p class="sub">People with access to ${esc(cl!.name)}.</p><div class="card">${table(["Name", "Email", "Role", "Access"], t.map((u: any) => [esc(u.name), esc(u.email), pill(u.role, "mute"), esc(u.access)]))}</div><div class="card"><h2>Activity log</h2><ul class="logs">${act.map((a: any) => `<li>${esc(a.text)} <small>· ${esc(a.who)} · ${esc(String(a.at).slice(0, 16).replace("T", " "))}</small></li>`).join("") || "<li>No activity yet.</li>"}</ul></div>`;
}
function viewSlides() {
  const r = slides!.rep, i = slides!.i, k = r.kpis.totals, ch = r.kpis.change; const cur = r.client.currency;
  const S = [
    `<div class="eyebrow">${esc(r.brand.name)}</div><h2>${esc(r.client.name)}</h2><div class="bar"></div><p>Performance report · last ${r.range} days to ${esc(r.asOf)}</p><p class="note">${esc(r.notice)}</p>`,
    `<h2>Headline numbers</h2><div class="bar"></div><div class="kpis"><div class="kpi"><small>Revenue</small><div class="big">${esc(money(k.revenue, cur))}</div>${chg(ch.revenue)}</div><div class="kpi"><small>ROAS</small><div class="big">${k.roas}x</div>${chg(ch.roas)}</div><div class="kpi"><small>Conversions</small><div class="big">${num(k.conversions)}</div>${chg(ch.conversions)}</div></div>`,
    `<h2>Where it came from</h2><div class="bar"></div>${table(["Channel", "Revenue", "ROAS", "Conversions"], r.channelTable.map((c: any) => [esc(c.name), esc(money(c.totals.revenue, cur)), c.paid ? c.totals.roas + "x" : "-", num(c.totals.conversions)]))}`,
    `<h2>Insights</h2><div class="bar"></div>${r.insights.length ? r.insights.map((x: any) => `<div class="insight ${x.kind}"><b>${esc(x.title)}</b><small>${esc(x.cause)}</small><small>Action: ${esc(x.action)}</small></div>`).join("") : "<p>No significant changes.</p>"}`,
    `<h2>Next 90 days</h2><div class="bar"></div><div class="big">${esc(money(r.outlook.revenue90, cur))}</div><p>Projected revenue (${esc(r.outlook.quality)} fit). ${esc(r.outlook.method)}</p>`];
  return `<div class="slides" id="slides" role="dialog" aria-modal="true" aria-label="Report presentation"><div class="slide" data-color="${esc(r.brand.color)}">${S[i]}</div><div class="slidebar"><button class="btn small" data-act="sprev" ${i === 0 ? "disabled" : ""}>← Back</button><span>${i + 1} / ${S.length}</span><button class="btn small" data-act="snext" ${i === S.length - 1 ? "disabled" : ""}>Next →</button><button class="btn small" data-act="sclose">Close</button></div></div>`;
}

async function render() {
  const seq = ++renderSeq; let html = "";
  try {
    if (screen === "intro") { const o = await fetch("/api/overview").then((r) => r.json()).catch(() => null); html = viewIntro(o); }
    else if (screen === "login") html = viewLogin();
    else if (screen === "clients") html = viewClients();
    else { const inner = await ({ dashboard: pDashboard, seo: pSeo, content: pContent, integrations: pIntegrations, reports: pReports, predictions: pPredictions, team: pTeam }[page])(); html = shell(inner); }
  } catch (e) { if (seq !== renderSeq) return; pageError = (e as Error).message; if (screen === "app") html = shell("<p>Could not load this page.</p>"); else html = `<div class="center"><div class="err">${esc(pageError)}</div></div>`; }
  if (seq !== renderSeq) return; root.innerHTML = html; applyColors(); if (screen === "app" && !slides) document.title = `${PAGES.find((p) => p[0] === page)![1]} · AIMO Platform`;
  if (slides) (document.querySelector("#slides .btn:not(:disabled)") as HTMLElement | null)?.focus();
}
function applyColors() { root.querySelectorAll<HTMLElement>("[data-color]").forEach((el) => { if (/^#[0-9a-fA-F]{6}$/.test(el.dataset.color ?? "")) el.style.setProperty("--brand", el.dataset.color!); }); }
async function enter(c: Cl) { cl = c; store.set("client", c.id); screen = "app"; page = "dashboard"; chans = null; draft = null; auditRes = null; clusterRes = null; pageError = ""; await render(); }
async function guard(fn: () => Promise<void>) { try { pageError = ""; await fn(); } catch (e) { pageError = (e as Error).message; await render(); } }
const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
function readBrief() { form.campaign = val("campaign"); form.topic = val("topic"); form.audience = val("audience"); form.voice = val("voice"); form.goal = val("goal"); form.start = val("start"); form.days = val("days"); form.platforms = [...document.querySelectorAll<HTMLInputElement>('input[name="plat"]:checked')].map((x) => x.value); return { campaign: form.campaign, platforms: form.platforms, topic: form.topic.trim(), audience: form.audience.trim(), voice: form.voice, goal: form.goal }; }

root.addEventListener("click", async (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-act]"); if (!el) return; const a = el.dataset.act;
  switch (a) {
    case "to-login": screen = "login"; loginError = ""; return render();
    case "demo": (document.getElementById("email") as HTMLInputElement).value = el.dataset.e!; (document.getElementById("pw") as HTMLInputElement).value = "demo-password"; return;
    case "signout": return signOut();
    case "switch": screen = "clients"; return render();
    case "pick": { const c = clients.find((x) => x.id === el.dataset.id); if (c) await enter(c); return; }
    case "nav": page = el.dataset.p as Page; pageError = ""; return render();
    case "sync": await guard(async () => { await api(`/api/integrations/${el.dataset.id}/sync`, {}); toast("Synced (sample data)"); await render(); }); return;
    case "decide": await guard(async () => { await api(`/api/content/${el.dataset.id}/decision`, { decision: el.dataset.d }); toast(el.dataset.d === "approved" ? "Approved" : "Rejected"); await render(); }); return;
    case "clear": await guard(async () => { await api("/api/content/clear", {}); toast("Calendar cleared"); await render(); }); return;
    case "present": await guard(async () => { slides = { i: 0, rep: await api(`/api/report?range=${val("rrange")}&style=${val("rstyle")}`) }; await render(); }); return;
    case "sprev": if (slides && slides.i > 0) { slides.i--; await render(); } return;
    case "snext": if (slides && slides.i < 4) { slides.i++; await render(); } return;
    case "sclose": slides = null; return render();
    case "report": await guard(async () => { const f = el.dataset.f!; const r: Response = await api(`/api/report?range=${val("rrange")}&style=${val("rstyle")}&format=${f}`); const url = URL.createObjectURL(await r.blob()); const l = document.createElement("a"); l.href = url; l.download = `${cl!.id}-report-${val("rrange")}d.${f}`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast(`Downloaded ${f.toUpperCase()}`); }); return;
  }
});
root.addEventListener("change", (ev) => {
  const el = ev.target as HTMLInputElement; const a = el.dataset.act;
  if (a === "range") { range = Number(el.value); void render(); }
  else if (a === "chan") { const boxes = [...document.querySelectorAll<HTMLInputElement>('input[data-act="chan"]:checked')].map((x) => x.value); chans = boxes; void render(); }
});
root.addEventListener("submit", async (ev) => {
  ev.preventDefault(); const f = ev.target as HTMLFormElement; const sub = (ev as SubmitEvent).submitter as HTMLElement | null;
  if (f.id === "login") {
    const email = val("email").trim(), password = val("pw"); const err = document.getElementById("lerr") as HTMLElement;
    if (!email || !password) { err.textContent = "Enter your email and password."; return; }
    busy = true; (document.getElementById("lgo") as HTMLButtonElement).disabled = true;
    try { const r = await api("/api/auth/login", { email, password }); token = r.token; user = r.user; store.set("token", token); clients = await api("/api/clients"); loginError = ""; busy = false; screen = "clients"; await render(); }
    catch (e) { busy = false; loginError = (e as Error).message; err.textContent = loginError; (document.getElementById("lgo") as HTMLButtonElement).disabled = false; }
  } else if (f.id === "brief") {
    const err = document.getElementById("berr")!; err.textContent = ""; const b = readBrief();
    try { if (sub?.dataset.act === "cal") { await api("/api/content/calendar", { brief: b, start: form.start, days: Number(form.days) }); toast("Calendar built; posts await approval"); draft = null; } else draft = await api("/api/content/generate", { brief: b }); await render(); }
    catch (e) { err.textContent = (e as Error).message; /* form keeps everything typed */ }
  } else if (f.id === "audit") {
    const err = document.getElementById("aerr")!; err.textContent = ""; try { auditRes = await api("/api/seo/audit", { html: val("html") }); const h = val("html"); await render(); (document.getElementById("html") as HTMLTextAreaElement).value = h; } catch (e) { err.textContent = (e as Error).message; }
  } else if (f.id === "cluster") {
    const err = document.getElementById("kerr")!; err.textContent = ""; try { const raw = val("kws"); clusterRes = await api("/api/seo/cluster", { keywords: raw.split("\n") }); await render(); (document.getElementById("kws") as HTMLTextAreaElement).value = raw; } catch (e) { err.textContent = (e as Error).message; }
  } else if (f.id === "brand") {
    const err = document.getElementById("bnerr")!; err.textContent = ""; try { await api("/api/brand", { name: val("bn"), color: val("bc") }); toast("Branding saved"); await render(); } catch (e) { err.textContent = (e as Error).message; }
  }
});
document.addEventListener("keydown", (e) => { if (!slides) return; if (e.key === "Escape") { slides = null; void render(); } else if (e.key === "ArrowRight" && slides.i < 4) { slides.i++; void render(); } else if (e.key === "ArrowLeft" && slides.i > 0) { slides.i--; void render(); } });

(async () => {
  token = store.get("token");
  if (token) { try { user = await api("/api/me"); clients = await api("/api/clients"); const c = clients.find((x) => x.id === store.get("client")); if (c) return void (await enter(c)); screen = "clients"; } catch { token = ""; user = null; } }
  await render();
})();
