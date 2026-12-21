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
    const origin = req.headers.get("origin");
    if (origin !== "https://aderova.online") return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "GET" || req.headers.get("origin") !== "https://aderova.online") {
    return json({ error: "Not found" }, 404);
  }

  const siteToken = Deno.env.get("ADEROVA_WEBSITE_METRICS_TOKEN");
  const supplied = req.headers.get("x-aderova-site-token") || "";
  if (!siteToken || !safeEqual(siteToken, supplied)) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Metrics service unavailable" }, 503);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: agency, error: agencyError } = await admin
      .from("organizations")
      .select("id,name")
      .eq("type", "agency")
      .eq("slug", "aderova-digital")
      .single();
    if (agencyError || !agency) return json({ error: "Agency workspace unavailable" }, 503);

    const from = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
    const to = new Date().toISOString().slice(0, 10);

    const [
      { count: activeClients, error: clientsError },
      { count: activeCampaigns, error: campaignsError },
      { count: campaignRows, error: metricsError },
      { data: leadStats, error: leadsError },
      { data: commerce, error: commerceError },
      { data: campaignMetrics, error: campaignDataError },
    ] = await Promise.all([
      admin.from("organizations").select("id", { count: "exact", head: true }).eq("type", "client").eq("status", "active"),
      admin.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "active"),
      admin.from("campaign_daily_metrics").select("id", { count: "exact", head: true }).gte("metric_date", from).lte("metric_date", to),
      admin.rpc("lead_stats", { p_from: from, p_to: to, p_client: null }),
      admin.rpc("commerce_summary", { p_from: from, p_to: to, p_client: null, p_currency: null, p_report_currency: null }),
      admin.from("campaign_daily_metrics").select("spend,client_org_id,organizations:client_org_id(base_currency)").gte("metric_date", from).lte("metric_date", to),
    ]);

    const errors = [clientsError, campaignsError, metricsError, leadsError, commerceError, campaignDataError].filter(Boolean);
    if (errors.length) {
      console.error("Pulse metrics query failed:", errors.map(e => e?.message).join(" | "));
      return json({ error: "Metrics could not be loaded" }, 503);
    }

    const ads = adMetrics || [];
    const byCurrency = new Map<string, { spend: number; impressions: number; clicks: number; platformLeads: number }>();
    // Daily ad-level data is used for marketing delivery figures only; campaign totals are separately not added to it.
    // Campaign spend is exposed below for currencies with no ad-level records, never summed with ad-level spend.
    for (const row of ads) {
      const currency = "NGN"; // Ad-level metric rows inherit their client base currency; resolve by client in the query below.
      const current = byCurrency.get(currency) || { spend: 0, impressions: 0, clicks: 0, platformLeads: 0 };
      current.spend += Number(row.spend || 0);
      current.impressions += Number(row.impressions || 0);
      current.clicks += Number(row.clicks || 0);
      current.platformLeads += Number(row.platform_leads || 0);
      byCurrency.set(currency, current);
    }

    const spendByCurrency: Record<string, number> = {};
    const campaignMetricResult = await admin
      .from("campaign_daily_metrics")
      .select("spend,impressions,clicks,platform_leads,client_org_id,organizations:client_org_id(base_currency)")
      .gte("metric_date", from)
      .lte("metric_date", to);
    if (campaignMetricResult.error) return json({ error: "Campaign metrics could not be loaded" }, 503);
    for (const row of campaignMetricResult.data || []) {
      const relation = row.organizations as unknown as { base_currency?: string } | null;
      const currency = relation?.base_currency || "NGN";
      spendByCurrency[currency] = (spendByCurrency[currency] || 0) + Number(row.spend || 0);
    }

    const commerceRows = commerce || [];
    const paidOrders = commerceRows.reduce((sum, row) => sum + Number(row.orders_counted || 0), 0);
    const paidOrderValueByCurrency: Record<string, number> = {};
    for (const row of commerceRows) {
      const currency = String(row.currency || "NGN").trim();
      paidOrderValueByCurrency[currency] = Number(row.net_revenue || 0);
    }

    return json({
      agency: "Aderova Digital",
      source: "Aderova Pulse CRM",
      window: { from, to, days: 30 },
      metrics: {
        activeClients: activeClients || 0,
        activeCampaigns: activeCampaigns || 0,
        campaignDaysWithMetrics: campaignRows || 0,
        leads: Number(leadStats?.[0]?.total || 0),
        qualifiedLeads: Number(leadStats?.[0]?.qualified || 0),
        wonLeads: Number(leadStats?.[0]?.won || 0),
        paidOrders,
        paidOrderValueByCurrency,
        campaignSpendByCurrency: spendByCurrency,
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Pulse metrics endpoint failed:", error instanceof Error ? error.name : "unknown");
    return json({ error: "Metrics temporarily unavailable" }, 503);
  }
});    const spendByCurrency: Record<string, number> = {};
    // Only aggregate spend by its original reporting currency; never add unlike currencies.
    for (const row of campaignMetrics || []) {
      const relation = row.organizations as unknown as { base_currency?: string } | null;
      const currency = relation?.base_currency || "NGN";
      spendByCurrency[currency] = (spendByCurrency[currency] || 0) + Number(row.spend || 0);
    }

    const commerceRows = commerce || [];
    const paidOrders = commerceRows.reduce((sum, row) => sum + Number(row.orders_counted || 0), 0);
    const paidOrderValueByCurrency: Record<string, number> = {};
    for (const row of commerceRows) {
      const currency = String(row.currency || "NGN").trim();
      paidOrderValueByCurrency[currency] = Number(row.net_revenue || 0);
    }

    return json({
      agency: "Aderova Digital",
      source: "Aderova Pulse CRM",
      window: { from, to, days: 30 },
      metrics: {
        activeClients: activeClients || 0,
        activeCampaigns: activeCampaigns || 0,
        campaignDaysWithMetrics: campaignRows || 0,
        leads: Number(leadStats?.[0]?.total || 0),
        qualifiedLeads: Number(leadStats?.[0]?.qualified || 0),
        wonLeads: Number(leadStats?.[0]?.won || 0),
        paidOrders,
        paidOrderValueByCurrency,
        campaignSpendByCurrency: spendByCurrency,
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Pulse metrics endpoint failed:", error instanceof Error ? error.name : "unknown");
    return json({ error: "Metrics temporarily unavailable" }, 503);
  }
});
