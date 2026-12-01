/** Template-based content engine. It composes posts from the brief with fixed templates and platform limits; it does not call a language model. */
import { addDays, rng } from "./data.js";
import type { Platform } from "./types.js";

export const PLATFORMS: Platform[] = ["instagram", "linkedin", "x", "facebook", "tiktok"];
export const VOICES = ["professional", "friendly", "inspiring", "bold"] as const;
export const GOALS = ["awareness", "leads", "launch", "engagement"] as const;
export const CAMPAIGNS = ["product launch", "brand awareness", "lead generation", "seasonal offer", "thought leadership"] as const;
export type Voice = (typeof VOICES)[number]; export type Goal = (typeof GOALS)[number];
export interface Brief { campaign: string; platforms: Platform[]; topic: string; audience: string; voice: Voice; goal: Goal }

export const LIMITS: Record<Platform, { max: number; tags: number; sweet: [number, number]; time: string; days: number[] }> = {
  instagram: { max: 2200, tags: 5, sweet: [125, 600], time: "09:00", days: [1, 3, 5, 6] }, linkedin: { max: 3000, tags: 3, sweet: [400, 1300], time: "08:30", days: [2, 3, 4] },
  x: { max: 280, tags: 2, sweet: [100, 260], time: "12:00", days: [1, 2, 3, 4, 5] }, facebook: { max: 2000, tags: 2, sweet: [80, 450], time: "10:00", days: [2, 4, 6] }, tiktok: { max: 2200, tags: 4, sweet: [50, 300], time: "19:00", days: [3, 5, 0] },
};
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

export function validateBrief(b: unknown): Brief {
  if (!b || typeof b !== "object") throw new Error("brief is required"); const o = b as Record<string, unknown>;
  const topic = typeof o.topic === "string" ? clean(o.topic) : "", audience = typeof o.audience === "string" ? clean(o.audience) : "";
  if (topic.length < 3 || topic.length > 120) throw new Error("topic must be 3 to 120 characters"); if (audience.length < 3 || audience.length > 80) throw new Error("audience must be 3 to 80 characters");
  if (!VOICES.includes(o.voice as Voice)) throw new Error(`voice must be one of ${VOICES.join(", ")}`); if (!GOALS.includes(o.goal as Goal)) throw new Error(`goal must be one of ${GOALS.join(", ")}`);
  const campaign = typeof o.campaign === "string" && (CAMPAIGNS as readonly string[]).includes(o.campaign) ? o.campaign : "brand awareness";
  if (!Array.isArray(o.platforms) || !o.platforms.length) throw new Error("choose at least one platform");
  const platforms = [...new Set(o.platforms)] as Platform[]; if (platforms.some((p) => !PLATFORMS.includes(p))) throw new Error(`platforms must be from ${PLATFORMS.join(", ")}`);
  return { campaign, platforms, topic, audience, voice: o.voice as Voice, goal: o.goal as Goal };
}

const STOPW = new Set(["the", "and", "for", "with", "your", "our", "that", "this", "from", "into", "are", "how", "what"]);
export function hashtags(topic: string, n: number): string[] {
  const words = topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOPW.has(w)); const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const tags = new Set<string>(); if (words.length >= 2) tags.add("#" + cap(words[0]) + cap(words[1])); for (const w of words) if (![...tags].some((t) => t.toLowerCase().includes(w))) tags.add("#" + cap(w));
  return [...tags].slice(0, n);
}
const HOOKS: Record<Voice, string[]> = {
  professional: ["{topic}: what {audience} should know.", "A practical look at {topic} for {audience}.", "Three questions {audience} ask us about {topic}."],
  friendly: ["Let's talk about {topic}, {audience}.", "Quick question for {audience}: how are you handling {topic}?", "Here is something {audience} keep asking us about {topic}."],
  inspiring: ["Imagine {topic} done right for {audience}.", "{audience} are redefining {topic}. Here is how.", "Small steps in {topic} make a big difference for {audience}."],
  bold: ["Stop guessing about {topic}.", "{audience}: you are overpaying for {topic}.", "{topic} is changing. {audience} who adapt will win."],
};
const BODY: Record<Goal, string[]> = {
  awareness: ["We put together what matters most so you can decide with confidence.", "Most of the confusion comes from a few details that are easy to fix.", "Here is the short version of what we have learned so far."],
  leads: ["We have a short checklist that shows where to start and what to skip.", "A 15-minute conversation is usually enough to see what fits.", "We can walk you through the options and the trade-offs."],
  launch: ["It is live now, built around what you told us you need.", "We built this after listening to what customers asked for.", "Everything is ready, and the first version is open to everyone."],
  engagement: ["Tell us what has worked for you and what has not.", "We read every reply and will share the best ideas.", "Which part matters most to you? We would like to hear."],
};
const CTA: Record<Goal, string[]> = {
  awareness: ["Follow for more.", "Save this for later.", "Share it with a colleague."],
  leads: ["Get the checklist: link in bio.", "Book a short call: link in bio.", "Ask us for the guide."],
  launch: ["See what is new today.", "Take a look: link in bio.", "Try it now."],
  engagement: ["Share your view in the comments.", "Reply and tell us.", "Vote in the comments."],
};
const PILLARS = ["Education", "Social proof", "Product spotlight", "Behind the scenes", "Offer"];
const ANGLE: Record<string, string> = { Education: "Tip: ", "Social proof": "Results: ", "Product spotlight": "Spotlight: ", "Behind the scenes": "Behind the scenes: ", Offer: "This week: " };
const fill = (t: string, b: Brief) => t.replace(/\{topic\}/g, b.topic).replace(/\{audience\}/g, b.audience);
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Shrink text to a limit: drop hashtags first, then trim at a word boundary. The result is always within `max`. */
export function fit(parts: { hook: string; body: string; cta: string; tags: string[] }, max: number): string {
  for (let k = parts.tags.length; k >= 0; k--) { const t = [parts.hook, parts.body, parts.cta, parts.tags.slice(0, k).join(" ")].filter(Boolean).join("\n\n"); if (t.length <= max) return t; }
  const head = [parts.hook, parts.body, parts.cta].filter(Boolean).join("\n\n"); const cut = head.slice(0, Math.max(0, max - 1)); const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).trimEnd() + "…";
}
export function score(text: string, p: Platform, tags: number): { score: number; notes: string[] } {
  const L = LIMITS[p]; const n = text.length; const notes: string[] = []; let s = 0;
  if (n >= L.sweet[0] && n <= L.sweet[1]) { s += 40; } else { const d = n < L.sweet[0] ? L.sweet[0] - n : n - L.sweet[1]; s += Math.max(0, 40 - Math.round((d / L.sweet[1]) * 60)); notes.push(n < L.sweet[0] ? "A little short for this platform." : "A little long for this platform."); }
  /(follow|get |see |share|link|comment|learn|join|book)/i.test(text) ? (s += 20) : notes.push("No clear call to action.");
  /(\?|\b\d\b)/.test(text) ? (s += 15) : notes.push("No question or number in the opening.");
  tags >= 1 && tags <= L.tags ? (s += 15) : notes.push("No hashtags.");
  text === text.toUpperCase() ? notes.push("All capitals.") : (s += 10);
  return { score: Math.min(100, s), notes };
}
export interface Post { platform: Platform; text: string; score: number; notes: string[]; hook: number; characters: number; limit: number }
export function compose(b: Brief, p: Platform, hookIdx: number, angle = ""): Post {
  const L = LIMITS[p]; const hook = angle + (angle ? fill(HOOKS[b.voice][hookIdx % 3], b).replace(/^./, (c) => c.toLowerCase()) : fill(HOOKS[b.voice][hookIdx % 3], b));
  const tags = hashtags(b.topic, L.tags); const text = fit({ hook: cap1(hook), body: BODY[b.goal][hookIdx % 3], cta: CTA[b.goal][hookIdx % 3], tags }, L.max);
  const used = tags.filter((t) => text.includes(t)).length; const sc = score(text, p, used);
  return { platform: p, text, score: sc.score, notes: sc.notes, hook: hookIdx % 3, characters: text.length, limit: L.max };
}
export function generate(b: Brief): Post[] {
  const out: Post[] = []; for (const p of b.platforms) for (let i = 0; i < 3; i++) out.push(compose(b, p, i));
  return out.sort((x, y) => y.score - x.score || x.platform.localeCompare(y.platform) || x.hook - y.hook);
}

export interface CalItem { date: string; time: string; platform: Platform; pillar: string; text: string; score: number }
export const MAX_DAYS = 30;
export function buildCalendar(b: Brief, start: unknown, days: unknown): CalItem[] {
  if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start + "T00:00:00Z")) || new Date(start + "T00:00:00Z").toISOString().slice(0, 10) !== start) throw new Error("start date must be a real date (YYYY-MM-DD)");
  const n = typeof days === "number" ? days : Number.NaN; if (!Number.isInteger(n) || n < 7 || n > MAX_DAYS) throw new Error(`days must be a whole number from 7 to ${MAX_DAYS}`);
  const r = rng(JSON.stringify(b)); const items: CalItem[] = []; let k = 0;
  for (let i = 0; i < n; i++) {
    const date = addDays(start, i); const dow = new Date(date + "T00:00:00Z").getUTCDay();
    for (const p of b.platforms) if (LIMITS[p].days.includes(dow)) { const pillar = PILLARS[k % PILLARS.length]; const post = compose(b, p, Math.floor(r() * 3), ANGLE[pillar]); items.push({ date, time: LIMITS[p].time, platform: p, pillar, text: post.text, score: post.score }); k++; }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.platform.localeCompare(b.platform));
}
