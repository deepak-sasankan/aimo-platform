import { CHANNELS } from "./data.js";
import type { ChannelId, Client, Day, Totals } from "./types.js";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const RANGES = [7, 30, 60, 90] as const;
export function sum(days: Day[]): Totals {
  const t = days.reduce((a, d) => ({ impressions: a.impressions + d.impressions, clicks: a.clicks + d.clicks, conversions: a.conversions + d.conversions, spend: a.spend + d.spend, revenue: a.revenue + d.revenue }), { impressions: 0, clicks: 0, conversions: 0, spend: 0, revenue: 0 });
  return { ...t, ctr: t.impressions ? r2((t.clicks / t.impressions) * 100) : 0, cvr: t.clicks ? r2((t.conversions / t.clicks) * 100) : 0, cpa: t.conversions ? r2(t.spend / t.conversions) : 0, roas: t.spend ? r2(t.revenue / t.spend) : 0, roi: t.spend ? r2(((t.revenue - t.spend) / t.spend) * 100) : 0 };
}
/** Daily totals across the chosen channels, oldest first. */
export function combined(client: Client, channels: ChannelId[]): Day[] {
  const n = client.channels.organic.length;
  return Array.from({ length: n }, (_, i) => { const base: Day = { date: client.channels.organic[i].date, impressions: 0, clicks: 0, conversions: 0, spend: 0, revenue: 0 }; for (const c of channels) { const d = client.channels[c][i]; base.impressions += d.impressions; base.clicks += d.clicks; base.conversions += d.conversions; base.spend += d.spend; base.revenue += d.revenue; } return base; });
}
export const pct = (cur: number, prev: number): number | null => (prev === 0 ? null : r2(((cur - prev) / prev) * 100));
export function window(days: Day[], range: number) { return { cur: days.slice(-range), prev: days.slice(-range * 2, -range) }; }

export function kpis(client: Client, range: number, channels: ChannelId[]) {
  const days = combined(client, channels); const { cur, prev } = window(days, range); const a = sum(cur), b = sum(prev);
  const hasPrev = prev.length === range;
  const d = (x: number, y: number) => (hasPrev ? pct(x, y) : null);
  return { totals: a, previous: hasPrev ? b : null, change: { impressions: d(a.impressions, b.impressions), clicks: d(a.clicks, b.clicks), conversions: d(a.conversions, b.conversions), spend: d(a.spend, b.spend), revenue: d(a.revenue, b.revenue), roas: d(a.roas, b.roas), roi: hasPrev ? r2(a.roi - b.roi) : null } };
}
export function channelTable(client: Client, range: number) {
  return CHANNELS.map((c) => { const status = client.integrations[c.integration]; const { cur, prev } = window(client.channels[c.id], range); const a = sum(cur), b = sum(prev);
    return { id: c.id, name: c.name, paid: c.paid, connected: status === "connected", totals: a, conversionsChange: prev.length === range ? pct(a.conversions, b.conversions) : null, revenueChange: prev.length === range ? pct(a.revenue, b.revenue) : null }; });
}
export const connectedChannels = (client: Client): ChannelId[] => CHANNELS.filter((c) => client.integrations[c.integration] === "connected").map((c) => c.id);
export function parseChannels(raw: string | null, client: Client): ChannelId[] | null {
  const ok = connectedChannels(client); if (raw === null) return ok; // absent = all connected; present but empty = none selected
  const want = [...new Set(raw.split(",").filter(Boolean))]; if (want.some((w) => !CHANNELS.some((c) => c.id === w))) return null;
  return want.filter((w) => ok.includes(w as ChannelId)) as ChannelId[];
}
