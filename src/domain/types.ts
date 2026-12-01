export type Role = "owner" | "analyst" | "client";
export type ChannelId = "organic" | "google_ads" | "meta_ads" | "linkedin_ads" | "email";
export type IntegrationId = "ga4" | "gsc" | "google_ads" | "meta_ads" | "linkedin_ads" | "mailchimp";
export type IntStatus = "connected" | "connecting" | "setup_required";
export type Platform = "instagram" | "linkedin" | "x" | "facebook" | "tiktok";

export interface Day { date: string; impressions: number; clicks: number; conversions: number; spend: number; revenue: number }
export interface Keyword { kw: string; volume: number; difficulty: number; cpc: number; rank: number; rankPrev: number }
export interface Issue { severity: "critical" | "high" | "medium"; title: string; detail: string; pages: number }
export interface Client {
  id: string; name: string; industry: string; currency: "INR" | "USD"; domain: string;
  integrations: Record<IntegrationId, IntStatus>; channels: Record<ChannelId, Day[]>; keywords: Keyword[]; issues: Issue[];
}
export interface Totals { impressions: number; clicks: number; conversions: number; spend: number; revenue: number; ctr: number; cvr: number; cpa: number; roas: number; roi: number }
