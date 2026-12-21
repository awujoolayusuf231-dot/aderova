import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://aderova.online",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-aderova-site-token",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    if (req.headers.get("origin") !== "https://aderova.online") return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "GET" || req.headers.get("origin") !== "https://aderova.online") {
    return json({ error: "Not found" }, 404);
  }

  const expectedToken = Deno.env.get("ADEROVA_WEBSITE_METRICS_TOKEN");
  const suppliedToken = req.headers.get("x-aderova-site-token") || "";
  if (!expectedToken || !safeEqual(expectedToken, suppliedToken)) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Metrics service unavailable" }, 503);

  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const { data: agency, error: agencyError } = await db.from("organizations").select("id")
      .eq("type", "agency").eq("slug", "aderova-digital").single();
    if (agencyError || !agency) return json({ error: "Agency workspace unavailable" }, 503);

    const from = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
    const to = new Date().toISOString().slice(0, 10);

    const [
      { count: activeClients, error: clientsError },
      { count: activeCampaigns, error: campaignsError },
      { count: campaignDays, error: metricCountError },
      { data: leadStats, error: leadsError },
      { data: campaignRows, error: campaignRowsError },
      { data: orders, error: ordersError },
      { data: clientOrgs, error: orgsError },
    ] = await Promise.all([
      db.from("organizations").select("id", { count: "exact", head: true }).eq("type", "client").eq("status", "active"),
      db.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "active"),
      db.from("campaign_daily_metrics").select("id", { count: "exact", head: true }).gte("metric_date", from).lte("metric_date", to),
      db.rpc("lead_stats", { p_from: from, p_to: to, p_client: null }),
      db.from("campaign_daily_metrics").select("spend,client_org_id").gte("metric_date", from).lte("metric_date", to),
      db.from("orders").select("currency,total_amount,refunded_amount").gte("order_date", from).lte("order_date", to)
        .eq("payment_status", "paid").neq("fulfilment_status", "cancelled"),
      db.from("organizations").select("id,base_currency").eq("type", "client"),
    ]);

    const errors = [clientsError, campaignsError, metricCountError, leadsError, campaignRowsError, ordersError, orgsError].filter(Boolean);
    if (errors.length) {
      console.error("Pulse aggregate metrics query failed:", errors.map((e) => e?.message).join(" | "));
      return json({ error: "Metrics could not be loaded" }, 503);
    }

    const currencyByClient = new Map((clientOrgs || []).map((org) => [org.id, org.base_currency || "NGN"]));
    const campaignSpendByCurrency: Record<string, number> = {};
    for (const row of campaignRows || []) {
      const currency = currencyByClient.get(row.client_org_id) || "NGN";
      campaignSpendByCurrency[currency] = (campaignSpendByCurrency[currency] || 0) + Number(row.spend || 0);
    }

    const paidOrderValueByCurrency: Record<string, number> = {};
    for (const order of orders || []) {
      const currency = String(order.currency || "NGN").trim();
      paidOrderValueByCurrency[currency] = (paidOrderValueByCurrency[currency] || 0)
        + Number(order.total_amount || 0) - Number(order.refunded_amount || 0);
    }

    return json({
      agency: "Aderova Digital",
      source: "Aderova Pulse CRM",
      window: { from, to, days: 30 },
      metrics: {
        activeClients: activeClients || 0,
        activeCampaigns: activeCampaigns || 0,
        campaignDaysWithMetrics: campaignDays || 0,
        leads: Number(leadStats?.[0]?.total || 0),
        qualifiedLeads: Number(leadStats?.[0]?.qualified || 0),
        wonLeads: Number(leadStats?.[0]?.won || 0),
        paidOrders: orders?.length || 0,
        paidOrderValueByCurrency,
        campaignSpendByCurrency,
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Pulse public metrics endpoint failed:", error instanceof Error ? error.name : "unknown");
    return json({ error: "Metrics temporarily unavailable" }, 503);
  }
});
