import type { Client, Keyword } from "./types.js";

// ---- keyword intelligence -------------------------------------------------
/** Approximate click-through rate by search position. A common industry-style curve; real CTR varies by query and SERP layout. */
export function ctrAt(rank: number): number { return rank <= 1 ? 0.3 : rank === 2 ? 0.16 : rank === 3 ? 0.1 : rank === 4 ? 0.07 : rank <= 5 ? 0.05 : rank <= 10 ? 0.03 : rank <= 20 ? 0.01 : 0.002; }
export type Intent = "transactional" | "commercial" | "informational" | "navigational" | "local";
export function intentOf(kw: string): Intent {
  const k = kw.toLowerCase();
  if (/\b(near me|nearby|near)\b/.test(k)) return "local";
  if (/\b(buy|price|prices|cost|order|discount|coupon|cheap|subscription|pricing|deal)\b/.test(k)) return "transactional";
  if (/\b(best|top|review|reviews|vs|alternatives?|compare|comparison)\b/.test(k)) return "commercial";
  if (/\b(how|what|why|when|guide|tips|ideas|tutorial|learn|meaning|examples?)\b/.test(k)) return "informational";
  return "informational";
}
export function opportunities(keywords: Keyword[]) {
  return keywords.map((k) => { const gain = k.rank > 3 ? Math.round(k.volume * (ctrAt(3) - ctrAt(k.rank))) : 0; return { ...k, intent: intentOf(k.kw), movement: k.rankPrev - k.rank, potentialClicks: gain, priority: Math.round(gain * (1 - k.difficulty / 100)) }; }).sort((a, b) => b.priority - a.priority || a.kw.localeCompare(b.kw));
}
export function overview(client: Client) {
  const pen = { critical: 10, high: 5, medium: 2 } as const; const score = Math.max(0, 100 - client.issues.reduce((a, i) => a + pen[i.severity], 0));
  return { healthScore: score, keywordsTracked: client.keywords.length, issueTypes: client.issues.length, affectedPages: client.issues.reduce((a, i) => a + i.pages, 0), keywords: opportunities(client.keywords), issues: client.issues, note: "Sample audit data for this demo client." };
}

// ---- on-page audit of pasted HTML ---------------------------------------
export const MAX_HTML = 500_000;
export interface Check { id: string; status: "pass" | "warn" | "fail"; message: string }
const attrs = (tag: string): Record<string, string> => { const o: Record<string, string> = {}; const re = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let m: RegExpExecArray | null; const body = tag.replace(/^<\s*[\w-]+/, "").replace(/\/?>$/, ""); while ((m = re.exec(body))) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ""; return o; };
const tags = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

export function auditHtml(input: string) {
  if (typeof input !== "string" || !input.trim()) throw new Error("paste the page HTML to audit");
  if (input.length > MAX_HTML) throw new Error(`HTML is too large (maximum ${MAX_HTML.toLocaleString("en")} characters)`);
  if (!/<[a-z][\s\S]*>/i.test(input)) throw new Error("that does not look like HTML");
  const html = input.replace(/<!--[\s\S]*?-->/g, ""); const checks: Check[] = []; let score = 100;
  const add = (id: string, status: Check["status"], message: string, penalty = 0) => { checks.push({ id, status, message }); if (status !== "pass") score -= penalty; };
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html); const t = title ? decode(title[1]) : "";
  if (!t) add("title", "fail", "No <title> found.", 15); else if (t.length < 30 || t.length > 60) add("title", "warn", `Title is ${t.length} characters; 30 to 60 usually displays in full.`, 5); else add("title", "pass", `Title length is good (${t.length}).`);
  const metas = tags(html, "meta").map(attrs); const desc = metas.find((m) => (m.name ?? "").toLowerCase() === "description");
  if (!desc || !(desc.content ?? "").trim()) add("description", "fail", "No meta description.", 10); else { const n = desc.content.trim().length; n < 70 || n > 160 ? add("description", "warn", `Meta description is ${n} characters; 70 to 160 is typical.`, 4) : add("description", "pass", `Meta description length is good (${n}).`); }
  const h1 = (html.match(/<h1\b/gi) ?? []).length; h1 === 0 ? add("h1", "fail", "No <h1> heading.", 10) : h1 > 1 ? add("h1", "warn", `${h1} <h1> headings; use one.`, 4) : add("h1", "pass", "Exactly one <h1>.");
  const levels = (html.match(/<h([1-6])\b/gi) ?? []).map((x) => Number(x[2])); let skip = false; for (let i = 1; i < levels.length; i++) if (levels[i] - levels[i - 1] > 1) skip = true;
  skip ? add("heading-order", "warn", "Heading levels skip (for example h2 to h4).", 3) : add("heading-order", "pass", "Heading levels are in order.");
  const imgs = tags(html, "img").map(attrs); const noAlt = imgs.filter((i) => !("alt" in i)).length;
  noAlt ? add("img-alt", "fail", `${noAlt} of ${imgs.length} images have no alt attribute.`, Math.min(12, 3 + noAlt)) : add("img-alt", "pass", imgs.length ? `All ${imgs.length} images have alt attributes.` : "No images on the page.");
  const links = tags(html, "link").map(attrs); links.some((l) => (l.rel ?? "").toLowerCase().split(/\s+/).includes("canonical") && l.href) ? add("canonical", "pass", "Canonical URL is set.") : add("canonical", "warn", "No canonical link.", 4);
  metas.some((m) => (m.name ?? "").toLowerCase() === "viewport") ? add("viewport", "pass", "Viewport meta tag is present.") : add("viewport", "fail", "No viewport meta tag; the page may not be mobile friendly.", 8);
  /<html\b[^>]*\blang\s*=/i.test(html) ? add("lang", "pass", "The html element declares a language.") : add("lang", "warn", "The html element has no lang attribute.", 3);
  const robots = metas.find((m) => (m.name ?? "").toLowerCase() === "robots"); /noindex/i.test(robots?.content ?? "") ? add("noindex", "fail", "A robots meta tag blocks indexing (noindex).", 20) : add("noindex", "pass", "The page is not blocked from indexing.");
  const ld = [...html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]); let bad = 0; for (const j of ld) { try { JSON.parse(j); } catch { bad++; } }
  !ld.length ? add("schema", "warn", "No JSON-LD structured data.", 4) : bad ? add("schema", "fail", `${bad} JSON-LD block(s) are not valid JSON.`, 6) : add("schema", "pass", `${ld.length} valid JSON-LD block(s).`);
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]; const empty = anchors.filter((a) => !a[2].replace(/<[^>]*>/g, "").trim() && !/<img\b/i.test(a[2]) && !/aria-label\s*=/i.test(a[1])).length;
  empty ? add("anchors", "warn", `${empty} link(s) have no text for users or crawlers.`, 3) : add("anchors", "pass", `${anchors.length} link(s), all with text.`);
  return { score: Math.max(0, Math.min(100, score)), checks, stats: { characters: input.length, images: imgs.length, links: anchors.length, headings: levels.length } };
}

// ---- keyword clustering --------------------------------------------------
export const MAX_KEYWORDS = 200;
const STOP = new Set(["a", "an", "the", "for", "to", "of", "in", "on", "and", "or", "with", "is", "are", "my", "your", "do", "i", "how", "what", "why", "when", "best", "top", "buy", "cheap", "online", "near", "me", "price", "cost", "review", "reviews", "vs", "guide", "tips", "ideas", "free"]);
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, (m) => (w.length - m.length >= 3 ? "" : m));
export function normalise(kw: string): string { return kw.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim(); }
export function clusterKeywords(list: unknown) {
  if (!Array.isArray(list)) throw new Error("keywords must be a list");
  const seen = new Set<string>(); const kws: string[] = [];
  for (const x of list) { if (typeof x !== "string") throw new Error("every keyword must be text"); const n = normalise(x); if (!n) continue; if (n.length > 80) throw new Error("keywords can be at most 80 characters"); if (!seen.has(n)) { seen.add(n); kws.push(n); } }
  if (!kws.length) throw new Error("add at least one keyword"); if (kws.length > MAX_KEYWORDS) throw new Error(`at most ${MAX_KEYWORDS} keywords at a time`);
  const items = kws.map((k) => ({ kw: k, intent: intentOf(k), core: new Set(k.split(" ").filter((w) => !STOP.has(w)).map(stem)) }));
  const clusters: { core: Set<string>; items: typeof items }[] = [];
  const jac = (a: Set<string>, b: Set<string>) => { if (!a.size || !b.size) return 0; let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); };
  for (const it of items) { const hit = clusters.find((c) => jac(c.core, it.core) > 0.5); if (hit) { hit.items.push(it); it.core.forEach((w) => hit.core.add(w)); } else clusters.push({ core: new Set(it.core), items: [it] }); }
  return clusters.map((c) => { const counts: Record<string, number> = {}; for (const i of c.items) counts[i.intent] = (counts[i.intent] ?? 0) + 1; const intent = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] as Intent; return { name: c.items.map((i) => i.kw.split(" ").filter((w) => !STOP.has(w)).join(" ") || i.kw).sort((a, b) => a.length - b.length || a.localeCompare(b))[0], intent, keywords: c.items.map((i) => i.kw) }; }).sort((a, b) => b.keywords.length - a.keywords.length || a.name.localeCompare(b.name));
}

// ---- 90-day roadmap ------------------------------------------------------
export function roadmap(client: Client) {
  const o = overview(client); const opp = o.keywords.filter((k) => k.priority > 0).slice(0, 4); const unranked = o.keywords.filter((k) => k.rank > 20).slice(0, 3);
  return [
    { phase: "Days 1 to 30: fix the foundations", tasks: o.issues.filter((i) => i.severity !== "medium").map((i) => `${i.title} (${i.pages} pages): ${i.detail}`) },
    { phase: "Days 31 to 60: lift near-miss rankings", tasks: opp.map((k) => `Improve the page for "${k.kw}" (rank ${k.rank}, about ${k.potentialClicks.toLocaleString("en")} extra monthly clicks at rank 3).`).concat(o.issues.filter((i) => i.severity === "medium").map((i) => `${i.title} (${i.pages} pages).`)) },
    { phase: "Days 61 to 90: grow new coverage", tasks: unranked.map((k) => `Publish new content for "${k.kw}" (currently rank ${k.rank}, ${k.volume.toLocaleString("en")} searches a month).`).concat(["Re-run the audit and compare health score and rankings against day 1."]) },
  ];
}
