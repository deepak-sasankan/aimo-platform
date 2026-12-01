/** Deterministic sample data for a fictional agency and four fictional clients. */
import type { ChannelId, Client, Day, IntegrationId, IntStatus, Issue, Keyword } from "./types.js";

export const AS_OF = "2026-11-30";
export const DAYS = 90;
export const AGENCY = "Nexus Digital Agency";
export const CHANNELS: { id: ChannelId; name: string; paid: boolean; integration: IntegrationId }[] = [
  { id: "organic", name: "Organic search", paid: false, integration: "ga4" },
  { id: "google_ads", name: "Google Ads", paid: true, integration: "google_ads" },
  { id: "meta_ads", name: "Meta Ads", paid: true, integration: "meta_ads" },
  { id: "linkedin_ads", name: "LinkedIn Ads", paid: true, integration: "linkedin_ads" },
  { id: "email", name: "Email", paid: false, integration: "mailchimp" },
];
export const INTEGRATIONS: { id: IntegrationId; name: string; kind: string }[] = [
  { id: "ga4", name: "Google Analytics 4", kind: "Web analytics" }, { id: "gsc", name: "Google Search Console", kind: "SEO data" }, { id: "google_ads", name: "Google Ads", kind: "Search and display" },
  { id: "meta_ads", name: "Meta Ads Manager", kind: "Paid social" }, { id: "linkedin_ads", name: "LinkedIn Ads", kind: "B2B advertising" }, { id: "mailchimp", name: "Mailchimp", kind: "Email marketing" },
];

export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const addDays = (d: string, n: number): string => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const dateRange = (end: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));

interface Spec {
  id: string; name: string; industry: string; currency: "INR" | "USD"; domain: string; scale: number; aov: number;
  off: IntegrationId[]; boost?: { ch: ChannelId; ctr?: number; cvr?: number; volume?: number }; slump?: { ch: ChannelId; cvr: number };
}
const SPECS: Spec[] = [
  { id: "ecoshop", name: "EcoShop Retail", industry: "ecommerce", currency: "INR", domain: "ecoshop.example", scale: 1, aov: 2400, off: ["linkedin_ads"], boost: { ch: "meta_ads", ctr: 1.28 } },
  { id: "volttech", name: "VoltTech B2B", industry: "b2b", currency: "USD", domain: "volttech.example", scale: 0.55, aov: 5200, off: ["meta_ads"], boost: { ch: "linkedin_ads", cvr: 1.35 } },
  { id: "luxhome", name: "LuxHome Interiors", industry: "home", currency: "INR", domain: "luxhome.example", scale: 0.7, aov: 18000, off: ["linkedin_ads", "mailchimp"], slump: { ch: "google_ads", cvr: 0.72 } },
  { id: "greenleaf", name: "GreenLeaf Foods", industry: "food", currency: "USD", domain: "greenleaf.example", scale: 0.85, aov: 42, off: ["linkedin_ads"], boost: { ch: "organic", volume: 1.22 } },
];
const CH: Record<ChannelId, { imp: number; ctr: number; cvr: number; cpc: number }> = {
  organic: { imp: 52000, ctr: 0.034, cvr: 0.022, cpc: 0 }, google_ads: { imp: 30000, ctr: 0.048, cvr: 0.03, cpc: 14 }, meta_ads: { imp: 70000, ctr: 0.017, cvr: 0.014, cpc: 6 },
  linkedin_ads: { imp: 12000, ctr: 0.009, cvr: 0.025, cpc: 38 }, email: { imp: 9000, ctr: 0.12, cvr: 0.035, cpc: 0 },
};
const KW: Record<string, string[]> = {
  ecommerce: ["buy organic cotton t-shirts", "sustainable fashion brands", "best eco friendly clothing", "organic cotton price", "how to wash organic cotton", "ethical clothing online", "bamboo socks", "zero waste gift ideas", "eco store near me", "recycled denim jeans", "vegan leather bags", "fair trade clothing"],
  b2b: ["fleet charging software", "ev charging management platform", "best fleet electrification tools", "how to plan ev charging depots", "fleet telematics pricing", "charging station load balancing", "ev fleet roi calculator", "volttech alternatives", "depot charging software", "what is smart charging", "ev fleet cost per mile", "charging network api"],
  home: ["luxury sofa sets", "buy designer dining table", "best interior designers near me", "modular kitchen cost", "how to choose curtains", "living room design ideas", "premium bedroom furniture", "sofa price india", "home decor online", "wooden wardrobe designs", "interior design packages", "what is biophilic design"],
  food: ["organic snack boxes", "buy vegan protein bars", "best healthy snack subscription", "plant based snacks price", "how to eat more fiber", "gluten free snack ideas", "healthy office snacks", "greenleaf snack box review", "low sugar granola", "what are superfoods", "nut free snacks for kids", "organic trail mix"],
};
const ISSUE_POOL: Omit<Issue, "pages">[] = [
  { severity: "critical", title: "Core Web Vitals: LCP above 4 s", detail: "Largest Contentful Paint is slow on key landing pages. Cause: unoptimised hero images. Fix: lazy-load below-the-fold images and serve WebP." },
  { severity: "critical", title: "Pages blocked from indexing", detail: "A noindex tag or robots rule keeps pages out of search results. Remove it from pages that should rank." },
  { severity: "high", title: "Missing meta descriptions", detail: "Pages without a meta description get an auto-generated snippet, which usually earns fewer clicks." },
  { severity: "high", title: "Broken internal links", detail: "Internal links return 404. Update or redirect them to keep crawl budget and link equity." },
  { severity: "medium", title: "No structured data on key pages", detail: "Product, FAQ or Article schema is missing, so pages are not eligible for rich results." },
  { severity: "medium", title: "Duplicate title tags", detail: "Several pages share a title, which makes it unclear which one should rank." },
];

function series(id: string, ch: ChannelId, spec: Spec): Day[] {
  const r = rng(`${id}:${ch}`); const c = CH[ch]; const dates = dateRange(AS_OF, DAYS); const paid = CHANNELS.find((x) => x.id === ch)!.paid;
  return dates.map((date, i) => {
    const dow = new Date(date + "T00:00:00Z").getUTCDay(); const season = dow === 0 || dow === 6 ? 0.82 : 1.04; const recent = i >= DAYS - 30;
    const trend = 1 + (i / DAYS) * 0.12; const n = () => 0.9 + r() * 0.2;
    const b = spec.boost?.ch === ch ? spec.boost : undefined, s = spec.slump?.ch === ch ? spec.slump : undefined;
    const imp = Math.round(c.imp * spec.scale * season * trend * n() * (recent && b?.volume ? b.volume : 1));
    const clicks = Math.round(imp * c.ctr * n() * (recent && b?.ctr ? b.ctr : 1));
    const conv = Math.round(clicks * c.cvr * n() * (recent && b?.cvr ? b.cvr : 1) * (recent && s ? s.cvr : 1));
    return { date, impressions: imp, clicks, conversions: conv, spend: paid ? Math.round(clicks * c.cpc * (spec.currency === "INR" ? 1 : 0.12) * n()) : 0, revenue: Math.round(conv * spec.aov * (0.95 + r() * 0.1)) };
  });
}

function build(spec: Spec): Client {
  const r = rng(spec.id + ":seo");
  const integrations = Object.fromEntries((["ga4", "gsc", "google_ads", "meta_ads", "linkedin_ads", "mailchimp"] as IntegrationId[]).map((k) => [k, spec.off.includes(k) ? (k === "mailchimp" ? "setup_required" : "connecting") : "connected"])) as Record<IntegrationId, IntStatus>;
  const empty = (): Day[] => dateRange(AS_OF, DAYS).map((date) => ({ date, impressions: 0, clicks: 0, conversions: 0, spend: 0, revenue: 0 }));
  const channels = Object.fromEntries(CHANNELS.map((c) => [c.id, integrations[c.integration] === "connected" ? series(spec.id, c.id, spec) : empty()])) as Record<ChannelId, Day[]>;
  const keywords: Keyword[] = KW[spec.industry].map((kw, i) => { const rank = [3, 8, 24, 5, 14, 11, 2, 31, 18, 7, 42, 9][i % 12] + Math.floor(r() * 3); return { kw, volume: Math.round((600 + r() * 20000) / 10) * 10, difficulty: 20 + Math.floor(r() * 65), cpc: Math.round((1 + r() * 7) * 100) / 100, rank, rankPrev: Math.max(1, rank + Math.floor(r() * 9) - 4) }; });
  const issues = ISSUE_POOL.map((x) => ({ ...x, pages: 4 + Math.floor(r() * 40) }));
  return { id: spec.id, name: spec.name, industry: spec.industry, currency: spec.currency, domain: spec.domain, integrations, channels, keywords, issues };
}
export const CLIENTS: Client[] = SPECS.map(build);
export const clientById = (id: string) => CLIENTS.find((c) => c.id === id);
export const AOV: Record<string, number> = Object.fromEntries(SPECS.map((s) => [s.id, s.aov]));
