import { addDays } from "./data.js";
import { combined } from "./metrics.js";
import type { ChannelId, Client } from "./types.js";

export function linearFit(ys: number[]) {
  const n = ys.length; const mx = (n - 1) / 2; const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; ys.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) ** 2; syy += (y - my) ** 2; });
  const slope = sxx ? sxy / sxx : 0, intercept = my - slope * mx;
  const sse = ys.reduce((a, y, i) => a + (y - (intercept + slope * i)) ** 2, 0);
  return { slope, intercept, n, mx, sxx, sigma: n > 2 ? Math.sqrt(sse / (n - 2)) : 0, r2: syy ? 1 - sse / syy : 0 };
}
type Metric = "clicks" | "conversions" | "revenue";
export const HORIZON = 90;

export function forecast(client: Client, channels: ChannelId[], metric: Metric = "clicks", horizon = HORIZON) {
  const days = combined(client, channels); const ys = days.map((d) => d[metric]); const f = linearFit(ys); const n = ys.length;
  const z = 1.645; // 90% band from the residual spread; a rough guide, not a statistical guarantee
  const band = (x: number) => f.sigma * Math.sqrt(1 + 1 / f.n + (f.sxx ? (x - f.mx) ** 2 / f.sxx : 0)); // prediction interval: widens away from the data
  const points = Array.from({ length: horizon }, (_, k) => { const v = Math.max(0, f.intercept + f.slope * (n + k)); return { date: addDays(days[n - 1].date, k + 1), value: Math.round(v), lo: Math.max(0, Math.round(v - z * band(n + k))), hi: Math.round(v + z * band(n + k)) }; });
  const total = points.reduce((a, p) => a + p.value, 0), recent = ys.slice(-horizon).reduce((a, b) => a + b, 0);
  return { metric, history: days.map((d) => ({ date: d.date, value: d[metric] })), points, total, vsRecentPct: recent ? Math.round(((total - recent) / recent) * 1000) / 10 : null, r2: Math.round(f.r2 * 100) / 100, quality: f.r2 >= 0.6 ? "stronger trend" : f.r2 >= 0.3 ? "moderate trend" : "noisy: treat as a rough guide", method: "Straight-line trend over the last 90 days, extended forward." };
}
