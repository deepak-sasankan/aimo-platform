import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIENTS, CHANNELS, clientById, addDays, dateRange, AS_OF } from "../src/domain/data.js";
import { combined, connectedChannels, kpis, pct, parseChannels, sum, channelTable } from "../src/domain/metrics.js";
import { insights } from "../src/domain/insights.js";
import { forecast, linearFit } from "../src/domain/forecast.js";
import { auditHtml, clusterKeywords, ctrAt, intentOf, overview, roadmap } from "../src/domain/seo.js";
import { LIMITS, PLATFORMS, buildCalendar, generate, validateBrief, fit, hashtags } from "../src/domain/content.js";
import { buildReport, csvCell, render, validateBrand, DEFAULT_BRAND } from "../src/domain/reports.js";

const ECO = clientById("ecoshop")!, LUX = clientById("luxhome")!;
const brief = (o: Record<string, unknown> = {}) => ({ campaign: "product launch", platforms: [...PLATFORMS], topic: "Eco bottles", audience: "runners", voice: "friendly", goal: "leads", ...o });

test("sample data is deterministic, 90 days, ends at AS_OF", () => {
  for (const c of CLIENTS) for (const ch of CHANNELS) { const d = c.channels[ch.id]; assert.equal(d.length, 90); assert.equal(d[89].date, AS_OF); }
  assert.deepEqual(clientById("ecoshop")!.channels.organic[10], ECO.channels.organic[10]);
  assert.equal(addDays("2026-02-28", 1), "2026-03-01"); assert.equal(dateRange("2026-12-01", 3).join(), "2026-11-29,2026-11-30,2026-12-01");
});
test("unconnected integrations produce zero data and are excluded from connected channels", () => {
  assert.ok(!connectedChannels(LUX).includes("email")); assert.equal(sum(LUX.channels.email).revenue, 0);
});
test("metrics math: totals, ratios, previous window, pct", () => {
  const ch = connectedChannels(ECO), k = kpis(ECO, 30, ch); const days = combined(ECO, ch);
  assert.equal(k.totals.clicks, days.slice(-30).reduce((a, d) => a + d.clicks, 0));
  assert.equal(k.previous!.revenue, days.slice(-60, -30).reduce((a, d) => a + d.revenue, 0));
  assert.equal(k.totals.roas, Math.round((k.totals.revenue / k.totals.spend) * 100) / 100);
  assert.equal(pct(110, 100), 10); assert.equal(pct(5, 0), null); assert.equal(pct(0, 0), null);
  const z = sum([]); assert.equal(z.roas, 0); assert.equal(z.ctr, 0); assert.equal(z.cpa, 0);
  assert.equal(kpis(ECO, 30, []).totals.revenue, 0);
});
test("parseChannels: defaults to connected, rejects unknown, dedupes", () => {
  assert.deepEqual(parseChannels(null, ECO), connectedChannels(ECO)); assert.equal(parseChannels("nope", ECO), null);
  assert.deepEqual(parseChannels("organic,organic", ECO), ["organic"]); assert.deepEqual(parseChannels("", ECO), [], "an explicit empty selection means none");
});
test("channel table totals reconcile with combined totals", () => {
  const t = channelTable(ECO, 30), all = kpis(ECO, 30, connectedChannels(ECO)).totals;
  assert.equal(t.reduce((a, c) => a + c.totals.revenue, 0), all.revenue);
});
test("insights are evidence-backed, ranked and labelled as estimates", () => {
  for (const c of CLIENTS) { const list = insights(c, 30); for (const i of list) { assert.ok(i.title && i.cause && i.action); assert.ok(!/guarantee/i.test(i.outcome)); } }
  assert.ok(insights(ECO, 30).some((i) => i.kind === "win" && /Meta/.test(i.title)), "ecoshop meta boost is detected");
  assert.ok(insights(LUX, 30).some((i) => i.kind === "risk" || /Google/.test(i.title)), "luxhome google slump is surfaced");
});
test("forecast: linear fit exact on a line, band widens, never negative", () => {
  const f = linearFit([1, 2, 3, 4, 5]); assert.ok(Math.abs(f.slope - 1) < 1e-9); assert.ok(Math.abs(f.intercept - 1) < 1e-9);
  const fc = forecast(ECO, connectedChannels(ECO), "revenue"); assert.equal(fc.history.length, 90);
  for (const p of fc.points) assert.ok(p.lo >= 0 && p.lo <= p.value && p.value <= p.hi);
  const first = fc.points[0], last = fc.points.at(-1)!; assert.ok(last.hi - last.lo >= first.hi - first.lo);
  assert.equal(fc.points[0].date, addDays(AS_OF, 1));
  const empty = forecast(ECO, [], "clicks"); assert.ok(empty.points.every((p) => p.value === 0));
});
test("seo: ctr curve is monotone; intent; opportunities reference real keywords", () => {
  for (let r = 1; r < 30; r++) assert.ok(ctrAt(r) >= ctrAt(r + 1)); assert.ok(ctrAt(1) > ctrAt(11));
  assert.equal(intentOf("buy running shoes"), "transactional"); assert.equal(intentOf("how to clean shoes"), "informational");
  const o = overview(ECO); assert.ok(o.keywords.length > 0); for (const op of o.keywords) assert.ok(ECO.keywords.some((k) => k.kw === op.kw)); assert.ok(o.keywords.every((k) => k.potentialClicks >= 0)); assert.ok(o.healthScore >= 0 && o.healthScore <= 100);
  assert.equal(roadmap(ECO).length, 3);
});
test("html audit: detects real problems, handles good pages and hostile input", () => {
  const bad = auditHtml("<html><body><h2>x</h2><img src=a.png><a href=/x></a></body></html>");
  const st = (id: string) => bad.checks.find((c: any) => c.id === id)?.status;
  assert.equal(st("title"), "fail"); assert.equal(st("description"), "fail"); assert.equal(st("h1"), "fail"); assert.equal(st("img-alt"), "fail"); assert.equal(st("lang"), "warn");
  const good = auditHtml(`<!doctype html><html lang="en"><head><title>${"A good page title for search results"}</title><meta name="description" content="${"d".repeat(130)}"><link rel="canonical" href="https://x.example/"><meta name="viewport" content="width=device-width"><script type="application/ld+json">{}</script></head><body><h1>Hello</h1><h2>Sub</h2><img src=a.png alt="a"><a href="/x">link</a></body></html>`);
  assert.ok(good.score > bad.score); assert.equal(good.checks.filter((c: any) => c.status === "fail").length, 0);
  assert.equal(auditHtml("<html><head><meta name=robots content=noindex></head></html>").checks.find((c: any) => c.id === "noindex")?.status, "fail");
  assert.throws(() => auditHtml(""), /paste/i); assert.throws(() => auditHtml(5 as never)); assert.throws(() => auditHtml("x".repeat(500_001)), /too large|at most/i);
  assert.doesNotThrow(() => auditHtml("<<<>>><h1><h1><img<script>"));
});
test("keyword clustering: groups variants, dedupes, validates, readable names", () => {
  const r = clusterKeywords(["running shoes", "Running Shoes", "best running shoes", "running shoe sale", "yoga mat", "yoga mats"]);
  assert.equal(r.flatMap((c) => c.keywords).length, 5, "duplicates removed");
  const run = r.find((c) => c.keywords.includes("running shoes"))!; assert.ok(run.keywords.includes("best running shoes")); assert.ok(!run.keywords.includes("yoga mat"));
  assert.match(run.name, /running shoes/); assert.ok(!/\bsho\b/.test(run.name));
  assert.throws(() => clusterKeywords([]), /at least one/); assert.throws(() => clusterKeywords("x" as never)); assert.throws(() => clusterKeywords([1] as never));
  assert.throws(() => clusterKeywords(Array.from({ length: 201 }, (_, i) => "kw" + i)), /at most/); assert.throws(() => clusterKeywords(["a".repeat(81)]), /80/);
  assert.equal(clusterKeywords(["!!!", "ok term"]).length, 1);
});
test("content: every generated post fits its platform for any topic, incl. long and symbol-heavy", () => {
  for (const topic of ["Eco bottles", "abc", "A very long topic name that keeps going and going well past any reasonable headline length for a short post", "C++ & <b>HTML</b> \"quotes\" 100%"]) {
    const posts = generate(validateBrief(brief({ topic })));
    assert.equal(posts.length, PLATFORMS.length * 3);
    for (const p of posts) { assert.ok(p.text.length <= LIMITS[p.platform].max, `${p.platform} ${p.text.length}`); assert.equal(p.characters, p.text.length); assert.ok(p.score >= 0 && p.score <= 100); assert.ok((p.text.match(/#\w+/g) ?? []).length <= LIMITS[p.platform].tags); }
  }
  assert.equal(fit({ hook: "h".repeat(400), body: "b", cta: "c", tags: ["#a"] }, 280).length <= 280, true);
  assert.ok(hashtags("the and of", 3).length <= 3); assert.deepEqual(hashtags("Reusable steel bottles", 5), ["#ReusableSteel", "#Bottles"], "no redundant fragments");
  const bodies = new Set(generate(validateBrief(brief({ platforms: ["x"] }))).map((p) => p.text.split("\n\n")[1])); assert.equal(bodies.size, 3, "posts vary in copy");
});
test("brief validation", () => {
  assert.throws(() => validateBrief(null)); assert.throws(() => validateBrief(brief({ platforms: [] })), /platform/); assert.throws(() => validateBrief(brief({ platforms: ["myspace"] })));
  assert.throws(() => validateBrief(brief({ topic: "" })), /topic/); assert.throws(() => validateBrief(brief({ topic: "t".repeat(201) }))); assert.throws(() => validateBrief(brief({ voice: "angry" })));
  assert.equal(validateBrief(brief({ platforms: ["x", "x"] })).platforms.length, 1);
});
test("calendar: valid dates and windows, cadence, ordering, bounds", () => {
  const b = validateBrief(brief()); const c = buildCalendar(b, "2026-12-01", 14);
  assert.ok(c.length > 0); for (const i of c) { assert.ok(i.date >= "2026-12-01" && i.date <= "2026-12-14"); assert.ok(i.text.length <= LIMITS[i.platform].max); }
  assert.deepEqual(c.map((i) => i.date + i.time), c.map((i) => i.date + i.time).slice().sort());
  assert.throws(() => buildCalendar(b, "2026-02-30", 7), /date/i); assert.throws(() => buildCalendar(b, "tomorrow", 7)); assert.throws(() => buildCalendar(b, "2026-12-01", 0)); assert.throws(() => buildCalendar(b, "2026-12-01", 31)); assert.throws(() => buildCalendar(b, "2026-12-01", 1.5)); assert.throws(() => buildCalendar(b, "2026-12-01", "7"));
  assert.ok(new Set(c.map((i) => i.pillar)).size > 1);
});
test("brand validation and report rendering: escaping, white label, csv formula safety", () => {
  assert.deepEqual(validateBrand({ name: " Acme ", color: "#ABCDEF" }), { name: "Acme", color: "#abcdef" });
  for (const bad of [null, { name: "", color: "#fff000" }, { name: "x", color: "red" }, { name: "x", color: "#12345" }, { name: "x".repeat(61), color: "#123456" }, { name: "x", color: "#12345g" }]) assert.throws(() => validateBrand(bad));
  const rep = buildReport(ECO, 30, connectedChannels(ECO), "detailed", { name: "<script>alert(1)</script>", color: "#123456" });
  const html = render(rep, "html").body; assert.ok(!html.includes("<script>alert(1)")); assert.ok(html.includes("&lt;script&gt;")); assert.ok(html.includes("#123456"));
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)"); assert.equal(csvCell('a,"b"'), '"a,""b"""'); assert.equal(csvCell(5), "5");
  assert.ok(render(rep, "csv").body.split("\n").length > 3); assert.match(render(rep, "md").body, /^# /m); assert.ok(!render(rep, "md").body.includes("<script>"), "markdown carries no raw HTML from names");
  const ex = buildReport(ECO, 30, connectedChannels(ECO), "executive", DEFAULT_BRAND); assert.ok(JSON.stringify(ex).length <= JSON.stringify(rep).length);
  const none = buildReport(ECO, 30, [], "executive", DEFAULT_BRAND); assert.doesNotThrow(() => render(none, "html"));
});
