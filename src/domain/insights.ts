/** Rule-based insights. Every sentence is built from measured changes between two equal windows; no language model is involved. */
import { CHANNELS } from "./data.js";
import { pct, sum, window, connectedChannels } from "./metrics.js";
import type { Client } from "./types.js";

export interface Insight { id: string; kind: "win" | "risk" | "action"; title: string; change: string; cause: string; action: string; outcome: string; confidence: "low" | "medium" | "high"; impact: number }
const sign = (n: number) => `${n >= 0 ? "+" : ""}${Math.round(n)}%`;

export function insights(client: Client, range = 30): Insight[] {
  const out: Insight[] = []; const live = connectedChannels(client);
  const rows = live.map((id) => { const name = CHANNELS.find((c) => c.id === id)!.name; const paid = CHANNELS.find((c) => c.id === id)!.paid; const { cur, prev } = window(client.channels[id], range); return { id, name, paid, a: sum(cur), b: sum(prev), hasPrev: prev.length === range }; });
  for (const r of rows) {
    if (!r.hasPrev || r.b.conversions < 10) continue;
    const dConv = pct(r.a.conversions, r.b.conversions)!; if (Math.abs(dConv) < 10) continue;
    const dClicks = pct(r.a.clicks, r.b.clicks) ?? 0, dCvr = pct(r.a.cvr, r.b.cvr) ?? 0; const up = dConv > 0;
    const cause = Math.abs(dClicks) >= Math.abs(dCvr) * 1.5 ? `more traffic (clicks ${sign(dClicks)}) while conversion rate moved ${sign(dCvr)}` : Math.abs(dCvr) >= Math.abs(dClicks) * 1.5 ? `a change in conversion rate (${sign(dCvr)}) on similar traffic (clicks ${sign(dClicks)})` : `both traffic (${sign(dClicks)} clicks) and conversion rate (${sign(dCvr)})`;
    let action: string, outcome: string;
    if (up && r.paid && r.a.spend > 0) { action = `Raise ${r.name} budget by 15%.`; outcome = `If returns hold at the current ROAS of ${r.a.roas}x, about ${Math.round(r.a.spend * 0.15 * r.a.roas).toLocaleString("en")} more revenue per ${range} days (an estimate that assumes constant returns).`; }
    else if (up) { action = `Keep investing in ${r.name} and repeat what changed.`; outcome = `Holding the new level adds roughly ${Math.max(0, r.a.conversions - r.b.conversions)} conversions per ${range} days.`; }
    else { action = `Review ${r.name} creative, targeting and landing pages for what changed.`; const rec = Math.round(r.b.cvr / 100 * r.a.clicks - r.a.conversions); outcome = `Restoring the earlier conversion rate on current traffic would recover about ${Math.max(0, rec)} conversions per ${range} days.`; }
    out.push({ id: `conv-${r.id}`, kind: up ? "win" : "risk", title: `${r.name} conversions ${up ? "rose" : "fell"} ${Math.abs(Math.round(dConv))}%`, change: `${r.b.conversions} to ${r.a.conversions} conversions over ${range} days`, cause: `Driven by ${cause}.`, action, outcome, confidence: r.b.conversions >= 100 ? "high" : r.b.conversions >= 30 ? "medium" : "low", impact: Math.abs(r.a.revenue - r.b.revenue) });
  }
  const paid = rows.filter((r) => r.paid && r.a.spend > 0).sort((x, y) => y.a.roas - x.a.roas);
  if (paid.length >= 2 && paid[0].a.roas >= paid.at(-1)!.a.roas * 1.5) {
    const best = paid[0], worst = paid.at(-1)!; const moved = Math.round(worst.a.spend * 0.15);
    out.push({ id: "realloc", kind: "action", title: `Move budget from ${worst.name} to ${best.name}`, change: `ROAS ${best.a.roas}x on ${best.name} against ${worst.a.roas}x on ${worst.name}`, cause: "The two paid channels return very different revenue per unit of spend.", action: `Shift 15% of ${worst.name} spend (${moved.toLocaleString("en")}) to ${best.name} and review after two weeks.`, outcome: `About ${Math.round(moved * (best.a.roas - worst.a.roas)).toLocaleString("en")} more revenue per ${range} days if ${best.name} keeps its ROAS (an estimate that assumes constant returns).`, confidence: "medium", impact: moved * (best.a.roas - worst.a.roas) });
  }
  for (const r of rows) if (r.paid && r.a.spend > 0 && r.a.roas < 1) out.push({ id: `loss-${r.id}`, kind: "risk", title: `${r.name} spends more than it earns`, change: `ROAS ${r.a.roas}x over ${range} days`, cause: "Revenue attributed to this channel is below its spend.", action: "Pause the weakest campaigns and rebuild around the best converting audience.", outcome: `Spend of ${r.a.spend.toLocaleString("en")} returned ${r.a.revenue.toLocaleString("en")}.`, confidence: r.a.conversions >= 30 ? "high" : "medium", impact: r.a.spend - r.a.revenue });
  return out.sort((x, y) => y.impact - x.impact).slice(0, 5);
}
