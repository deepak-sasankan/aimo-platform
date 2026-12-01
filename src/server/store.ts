/** File-backed state: calendars, approvals, integration sync times, brand settings and the activity feed. Sample metrics are generated in code. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CalItem } from "../domain/content.js";
import { DEFAULT_BRAND, type Brand } from "../domain/reports.js";

export type Decision = "pending" | "approved" | "rejected";
export interface StoredItem extends CalItem { id: string; status: Decision; decidedBy?: string }
export interface Activity { at: string; who: string; text: string }
interface State { calendar: Record<string, StoredItem[]>; synced: Record<string, Record<string, string>>; brand: Record<string, Brand>; activity: Record<string, Activity[]>; seq: number }
const empty = (): State => ({ calendar: {}, synced: {}, brand: {}, activity: {}, seq: 0 });
export const MAX_ITEMS = 300, MAX_ACTIVITY = 50;

export class Store {
  private s: State; private file: string;
  constructor(dir: string, private now: () => number = Date.now) {
    mkdirSync(dir, { recursive: true }); this.file = join(dir, "state.json"); let loaded = empty();
    if (existsSync(this.file)) { try { loaded = { ...empty(), ...(JSON.parse(readFileSync(this.file, "utf8")) as State) }; } catch { /* corrupt file: start clean */ } }
    this.s = loaded;
  }
  private save() { const tmp = `${this.file}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(this.s)); renameSync(tmp, this.file); }
  log(client: string, who: string, text: string) { const l = (this.s.activity[client] ??= []); l.unshift({ at: new Date(this.now()).toISOString(), who, text }); l.length = Math.min(l.length, MAX_ACTIVITY); }
  activity(client: string): Activity[] { return this.s.activity[client] ?? []; }
  calendar(client: string): StoredItem[] { return this.s.calendar[client] ?? []; }
  addItems(client: string, items: CalItem[], who: string): StoredItem[] {
    const list = (this.s.calendar[client] ??= []); const room = MAX_ITEMS - list.length; if (items.length > room) throw new Error(`the calendar can hold ${MAX_ITEMS} posts; ${room} slots left`);
    const added = items.map((i) => ({ ...i, id: `p${++this.s.seq}`, status: "pending" as Decision })); list.push(...added); this.log(client, who, `Generated a calendar of ${added.length} posts for approval`); this.save(); return added;
  }
  decide(client: string, id: string, d: Decision, who: string): StoredItem | undefined {
    const it = this.calendar(client).find((x) => x.id === id); if (!it) return undefined; it.status = d; it.decidedBy = who; this.log(client, who, `${d === "approved" ? "Approved" : "Rejected"} a ${it.platform} post for ${it.date}`); this.save(); return it;
  }
  clearCalendar(client: string, who: string) { const n = this.calendar(client).length; this.s.calendar[client] = []; this.log(client, who, `Cleared ${n} calendar posts`); this.save(); }
  syncedAt(client: string, integ: string): string | undefined { return this.s.synced[client]?.[integ]; }
  markSynced(client: string, integ: string, who: string) { (this.s.synced[client] ??= {})[integ] = new Date(this.now()).toISOString(); this.log(client, who, `Re-read the ${integ} sample connector`); this.save(); }
  brand(client: string): Brand { return this.s.brand[client] ?? DEFAULT_BRAND; }
  setBrand(client: string, b: Brand, who: string) { this.s.brand[client] = b; this.log(client, who, `Updated white-label branding to "${b.name}"`); this.save(); }
}
