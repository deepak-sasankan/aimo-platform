import { AGENCY, AS_OF, CHANNELS } from "./data.js";
import { forecast } from "./forecast.js";
import { insights } from "./insights.js";
import { channelTable, kpis } from "./metrics.js";
import type { ChannelId, Client } from "./types.js";

export interface Brand { name: string; color: string }
export const DEFAULT_BRAND: Brand = { name: AGENCY, color: "#6366f1" };
export const STYLES = ["executive", "detailed"] as const; export type Style = (typeof STYLES)[number];
export const FORMATS = ["json", "md", "html", "csv"] as const; export type Format = (typeof FORMATS)[number];
export function validateBrand(b: unknown): Brand {
  if (!b || typeof b !== "object") throw new Error("brand is required"); const o = b as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.replace(/[\u0000-\u001f]/g, " ").trim() : ""; if (name.length < 2 || name.length > 60) throw new Error("brand name must be 2 to 60 characters");
  if (typeof o.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o.color)) throw new Error("brand colour must look like #6366f1"); return { name, color: o.color.toLowerCase() };
}
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const csvCell = (v: string | number): string => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const money = (n: number, c: string) => new Intl.NumberFormat("en", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

export function buildReport(client: Client, range: number, channels: ChannelId[], style: Style, brand: Brand) {
  const k = kpis(client, range, channels); const f = forecast(client, channels, "revenue");
  const ins = insights(client, range).filter((i) => i.id.startsWith("conv-") ? channels.includes(i.id.slice(5) as ChannelId) : true);
  return { client: { id: client.id, name: client.name, currency: client.currency }, brand, range, asOf: AS_OF, style, channels, kpis: k, channelTable: channelTable(client, range).filter((c) => channels.includes(c.id)), insights: style === "executive" ? ins.slice(0, 3) : ins,
    funnel: [{ stage: "Impressions", value: k.totals.impressions }, { stage: "Clicks", value: k.totals.clicks }, { stage: "Conversions", value: k.totals.conversions }],
    outlook: { revenue90: f.total, quality: f.quality, method: f.method }, notice: "Generated from sample data with rule-based analysis." };
}
type Report = ReturnType<typeof buildReport>;
const chg = (n: number | null) => (n === null ? "n/a" : `${n >= 0 ? "+" : ""}${n}%`);

export function render(rep: Report, format: Exclude<Format, "json">): { body: string; type: string; ext: string } {
  const c = rep.client.currency, t = rep.kpis.totals, ch = rep.kpis.change; const title = `${rep.client.name}: marketing performance, last ${rep.range} days`;
  const rows = rep.channelTable.map((x) => [x.name, x.connected ? "connected" : "not connected", x.totals.impressions, x.totals.clicks, x.totals.conversions, x.totals.spend, x.totals.revenue, x.totals.roas || ""]);
  const head = ["Channel", "Status", "Impressions", "Clicks", "Conversions", "Spend", "Revenue", "ROAS"];
  if (format === "csv") return { body: [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n", type: "text/csv; charset=utf-8", ext: "csv" };
  const lines = [`Revenue ${money(t.revenue, c)} (${chg(ch.revenue)})`, `Spend ${money(t.spend, c)} (${chg(ch.spend)})`, `Conversions ${t.conversions.toLocaleString("en")} (${chg(ch.conversions)})`, `ROAS ${t.roas || "n/a"}x, ROI ${t.roi}%`];
  if (format === "md") {
    const cell = (v: unknown) => String(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
    return { body: (`# ${title}\n\n_${rep.brand.name}, data as of ${rep.asOf}_\n\n${lines.map((l) => `- ${l}`).join("\n")}\n\n## Channels\n\n| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n${rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n")}\n\n## Insights\n\n${rep.insights.map((i) => `- **${cell(i.title)}**: ${cell(i.cause)} ${cell(i.action)} ${cell(i.outcome)}`).join("\n") || "_No notable changes._"}\n\n_${rep.notice}_\n`).replace(/</g, "&lt;").replace(/>/g, "&gt;"), type: "text/markdown; charset=utf-8", ext: "md" };
  }
  const color = /^#[0-9a-f]{6}$/i.test(rep.brand.color) ? rep.brand.color : "#6366f1";
  return { body: `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px system-ui;margin:32px;color:#1b1f2a}h1{font-size:22px;margin:0}header{border-bottom:3px solid ${color};padding-bottom:10px;margin-bottom:18px}header small{color:#667}h2{font-size:15px;color:${color}}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d8dce6;padding:6px 10px;text-align:left}th{background:#f1f3f9}.k{display:flex;gap:12px;flex-wrap:wrap}.k div{border:1px solid #d8dce6;border-radius:8px;padding:10px 14px;min-width:150px}.k b{display:block;font-size:20px}</style><header><small>${esc(rep.brand.name)}</small><h1>${esc(title)}</h1></header><div class="k">${lines.map((l) => { const [a, ...b] = l.split(" "); return `<div><small>${esc(a)}</small><b>${esc(b.join(" "))}</b></div>`; }).join("")}</div><h2>Channels</h2><table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table><h2>Insights</h2>${rep.insights.map((i) => `<p><b>${esc(i.title)}</b><br>${esc(i.cause)} ${esc(i.action)} ${esc(i.outcome)}</p>`).join("") || "<p>No notable changes.</p>"}<p><small>${esc(rep.notice)} Data as of ${esc(rep.asOf)}.</small></p></html>`, type: "text/html; charset=utf-8", ext: "html" };
}
export const channelName = (id: string) => CHANNELS.find((c) => c.id === id)?.name ?? id;
