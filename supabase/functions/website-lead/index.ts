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
function short(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean ? clean.slice(0, max) : null;
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function digits(value: string) { return value.replace(/\D/g, "").slice(0, 30); }

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: origin ? corsHeaders(origin) : {} });
  if (req.method !== "POST" || !origin) return new Response("Not found", { status: 404 });
  let domain: string;
  try {
    const parsedOrigin = new URL(origin);
    if (!["https:", "http:"].includes(parsedOrigin.protocol)) return new Response("Forbidden", { status: 403 });
    domain = parsedOrigin.hostname.toLowerCase();
  } catch { return new Response("Forbidden", { status: 403 }); }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Lead capture is not configured." }, 503, origin);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12_000) return json({ error: "Request is too large." }, 413, origin);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body");
  } catch { return json({ error: "Invalid JSON." }, 400, origin); }

  const writeKey = short(body.write_key, 128);
  const submissionId = body.submission_id;
  const fullName = short(body.full_name, 160);
  const email = short(body.email, 320)?.toLowerCase() ?? null;
  const phone = short(body.phone, 40);
  const phoneDigits = phone ? digits(phone) : "";
  const consent = body.consent === true;
  const landingPage = short(body.landing_page, 2048);
  const sourceLabel = short(body.form_label, 100) ?? "Website form";

  if (!writeKey || !isUuid(submissionId)) return json({ error: "Invalid tracking credentials or submission ID." }, 401, origin);
  if (!fullName || fullName.length < 2 || (!email && !phoneDigits) || !consent) {
    return json({ error: "Enter your name, an email address or phone number, and confirm consent." }, 400, origin);
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400, origin);
  if (phone && phoneDigits.length < 7) return json({ error: "Enter a valid phone number." }, 400, origin);

  let page: URL | null = null;
  try { if (landingPage) page = new URL(landingPage); } catch { return json({ error: "Invalid landing page." }, 400, origin); }
  if (page && page.hostname.toLowerCase() !== domain) return json({ error: "Landing page does not match this website." }, 403, origin);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: site, error: siteError } = await admin.from("website_tracking_sites")
    .select("id,client_org_id,domain")
    .eq("domain", domain)
    .eq("write_key_hash", await sha256(writeKey))
    .eq("is_active", true)
    .maybeSingle();
  if (siteError || !site) return json({ error: "Unknown site or invalid tracking key." }, 403, origin);

  const { data: duplicate } = await admin.from("leads").select("id").eq("tracking_event_id", submissionId).maybeSingle();
  if (duplicate?.id) return json({ ok: true, duplicate: true, lead_id: duplicate.id }, 200, origin);

  const { count, error: rateError } = await admin.from("leads").select("id", { count: "exact", head: true })
    .eq("website_tracking_site_id", site.id)
    .gte("created_at", new Date(Date.now() - 60_000).toISOString());
  if (rateError) return json({ error: "Could not validate request volume." }, 503, origin);
  if ((count ?? 0) >= 30) return json({ error: "Please try again shortly." }, 429, origin);

  let customerId: string | null = null;
  if (email) {
    const { data } = await admin.from("customers").select("id").eq("client_org_id", site.client_org_id).eq("email", email).maybeSingle();
    customerId = data?.id ?? null;
  }
  if (!customerId && phoneDigits) {
    const { data } = await admin.from("customers").select("id").eq("client_org_id", site.client_org_id).eq("phone_normalized", phoneDigits).maybeSingle();
    customerId = data?.id ?? null;
  }
  if (!customerId) {
    const { data, error } = await admin.from("customers").insert({
      client_org_id: site.client_org_id,
      full_name: fullName,
      email,
      phone,
    }).select("id").single();
    if (error || !data?.id) return json({ error: "We could not save your contact details. Please try again." }, 500, origin);
    customerId = data.id;
  }

  const tracking = (key: string, max: number) => short(body[key], max);
  const { data: lead, error: leadError } = await admin.from("leads").insert({
    client_org_id: site.client_org_id,
    customer_id: customerId,
    source: "website",
    source_label: sourceLabel,
    website_tracking_site_id: site.id,
    tracking_event_id: submissionId,
    utm_source: tracking("utm_source", 300),
    utm_medium: tracking("utm_medium", 300),
    utm_campaign: tracking("utm_campaign", 300),
    utm_content: tracking("utm_content", 300),
    utm_term: tracking("utm_term", 300),
    click_id: tracking("click_id", 300),
    landing_page: page ? `${page.origin}${page.pathname}`.slice(0, 500) : null,
  }).select("id").single();
  if (leadError || !lead?.id) {
    if (leadError?.code === "23505") {
      const { data: saved } = await admin.from("leads").select("id").eq("tracking_event_id", submissionId).maybeSingle();
      if (saved?.id) return json({ ok: true, duplicate: true, lead_id: saved.id }, 200, origin);
    }
    return json({ error: "We could not record this lead. Please try again." }, 500, origin);
  }
  return json({ ok: true, lead_id: lead.id }, 201, origin);
});
