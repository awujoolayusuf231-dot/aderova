import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });
function hex(bytes: ArrayBuffer) { return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sha256(value: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function short(value: unknown, max: number): string | null { if (typeof value !== "string") return null; const clean = value.trim(); return clean ? clean.slice(0, max) : null; }
function isUuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: origin ? corsHeaders(origin) : {} });
  if (req.method !== "POST" || !origin) return new Response("Not found", { status: 404 });
  let domain: string;
  try { domain = new URL(origin).hostname.toLowerCase(); } catch { return new Response("Forbidden", { status: 403 }); }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Analytics service is not configured." }, 503, origin);
  let body: Record<string, unknown>;
  try { const raw = await req.text(); if (raw.length > 24_000) return json({ error: "Request is too large." }, 413, origin); body = JSON.parse(raw); }
  catch { return json({ error: "Invalid JSON." }, 400, origin); }
  const writeKey = short(body.write_key, 128);
  if (!writeKey) return json({ error: "Missing site key." }, 401, origin);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: site, error: siteError } = await admin.from("website_tracking_sites").select("id,domain")
    .eq("domain", domain).eq("write_key_hash", await sha256(writeKey)).eq("is_active", true).maybeSingle();
  if (siteError || !site) return json({ error: "Unknown site or invalid tracking key." }, 403, origin);
  const input = Array.isArray(body.events) ? body.events : [body.event];
  if (!input.length || input.length > 20) return json({ error: "Send between 1 and 20 events per request." }, 400, origin);
  const { count: recentCount, error: rateError } = await admin.from("website_events").select("id", { count: "exact", head: true })
    .eq("site_id", site.id).gte("received_at", new Date(Date.now() - 60_000).toISOString());
  if (rateError) return json({ error: "Could not validate request volume." }, 503, origin);
  if ((recentCount ?? 0) > 3000) return json({ error: "Site event limit reached. Try again shortly." }, 429, origin);
  const now = Date.now();
  const rows = [];
  for (const rawEvent of input) {
    if (!rawEvent || typeof rawEvent !== "object") continue;
    const e = rawEvent as Record<string, unknown>;
    if (!isUuid(e.event_id) || !isUuid(e.visitor_id) || !isUuid(e.session_id)) continue;
    const pageUrl = short(e.page_url, 2048);
    if (!pageUrl) continue;
    let parsed: URL;
    try { parsed = new URL(pageUrl); } catch { continue; }
    if (parsed.hostname.toLowerCase() !== domain || !["http:", "https:"].includes(parsed.protocol)) continue;
    parsed.search = ""; parsed.hash = "";
    const occurred = new Date(typeof e.occurred_at === "string" ? e.occurred_at : now);
    const stamp = Number.isFinite(occurred.getTime()) ? Math.min(now + 300_000, Math.max(now - 7 * 86400_000, occurred.getTime())) : now;
    const device = e.device_type === "mobile" || e.device_type === "tablet" || e.device_type === "desktop" ? e.device_type : "unknown";
    rows.push({ site_id: site.id, event_id: e.event_id, visitor_id: e.visitor_id, session_id: e.session_id,
      event_name: e.event_name === "custom" ? "custom" : "page_view", page_url: parsed.toString(),
      page_path: short(e.page_path, 500) ?? parsed.pathname.slice(0, 500) ?? "/", page_title: short(e.page_title, 300),
      referrer: (() => { try { const r = new URL(String(e.referrer ?? "")); r.search = ""; r.hash = ""; return short(r.toString(), 2048); } catch { return null; } })(), utm_source: short(e.utm_source, 200), utm_medium: short(e.utm_medium, 200),
      utm_campaign: short(e.utm_campaign, 200), utm_term: short(e.utm_term, 200), utm_content: short(e.utm_content, 200),
      device_type: device, occurred_at: new Date(stamp).toISOString() });
  }
  if (!rows.length) return json({ accepted: 0 }, 200, origin);
  const { error: insertError } = await admin.from("website_events").upsert(rows, { onConflict: "site_id,event_id", ignoreDuplicates: true });
  if (insertError) return json({ error: "Could not record analytics events." }, 500, origin);
  return json({ accepted: rows.length }, 202, origin);
});
