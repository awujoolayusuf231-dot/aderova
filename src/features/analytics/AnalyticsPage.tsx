import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import type { PortalContext } from '@/app/portal-context';
import { useClients } from '@/features/clients/api';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { formatNumber } from '@/lib/format';

type Site = { id: string; client_org_id: string; label: string; domain: string; is_active: boolean; created_at: string };
type Daily = { day: string; pageviews: number; sessions: number };
type Ranked = { page_path?: string; source?: string; views?: number; visits?: number };
type Summary = { pageviews: number; sessions: number; visitors: number; sites: number; daily: Daily[]; top_pages: Ranked[]; sources: Ranked[] };
type NewSite = { site_id: string; write_key: string; domain: string };

const EMPTY: Summary = { pageviews: 0, sessions: 0, visitors: 0, sites: 0, daily: [], top_pages: [], sources: [] };
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
function exportDailyCsv(rows: Daily[], from: string, to: string) {
  const csv = ['Date,Pageviews,Sessions', ...rows.map((r) => `${r.day},${r.pageviews},${r.sessions}`)].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a'); a.href = url; a.download = `aderova-website-traffic-${from}-to-${to}.csv`; a.click(); URL.revokeObjectURL(url);
}

function trackingSnippet(key: string, endpoint: string, publishableKey: string) {
  return `<script>\n(function(){\n  var KEY=${JSON.stringify(key)};\n  var ENDPOINT=${JSON.stringify(endpoint)};\n  var PUBLIC_KEY=${JSON.stringify(publishableKey)};\n  var visitor, session;\n  try { visitor=localStorage.getItem('aderova_visitor') || crypto.randomUUID(); localStorage.setItem('aderova_visitor',visitor); } catch(e) { visitor=crypto.randomUUID(); }\n  try { session=sessionStorage.getItem('aderova_session') || crypto.randomUUID(); sessionStorage.setItem('aderova_session',session); } catch(e) { session=crypto.randomUUID(); }\n  function track(){\n    var q=new URLSearchParams(location.search);\n    var ua=navigator.userAgent;\n    var device=/tablet|ipad/i.test(ua)?'tablet':/mobile|android|iphone/i.test(ua)?'mobile':'desktop';\n    var event={event_id:crypto.randomUUID(),visitor_id:visitor,session_id:session,event_name:'page_view',page_url:location.href,page_path:location.pathname,page_title:document.title,referrer:document.referrer||null,utm_source:q.get('utm_source'),utm_medium:q.get('utm_medium'),utm_campaign:q.get('utm_campaign'),utm_term:q.get('utm_term'),utm_content:q.get('utm_content'),device_type:device,occurred_at:new Date().toISOString()};\n    fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','apikey':PUBLIC_KEY},body:JSON.stringify({write_key:KEY,event:event}),keepalive:true}).catch(function(){});\n  }\n  if(document.readyState==='complete'||document.readyState==='interactive') track(); else document.addEventListener('DOMContentLoaded',track,{once:true});\n  var push=history.pushState; history.pushState=function(){push.apply(this,arguments); track();};\n  window.addEventListener('popstate',track);\n})();\n</script>`;
}

function leadConversionSnippet(writeKey: string, endpoint: string, publishableKey: string, pixelId: string, formUrl: string, formLabel: string) {
  const safeFormUrl = formUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!-- Replace the existing form iframe with this block. -->
<iframe
  title="Order form"
  src="${safeFormUrl}"
  width="100%"
  height="600"
  frameborder="0"
  scrolling="no"
  style="border:0;width:100%"
></iframe>

<section id="aderova-lead-confirm" style="max-width:520px;margin:18px auto;padding:16px;border:1px solid #e5e7eb;border-radius:12px;font-family:Arial,sans-serif">
  <h3 style="margin:0 0 8px;font-size:18px">Confirm your order request</h3>
  <p style="margin:0 0 14px;color:#667085;font-size:14px">After the form above displays “Thank you for order”, confirm the same contact details here so the business can follow up.</p>
  <form id="aderova-lead-form">
    <label style="display:block;margin:10px 0 4px;font-size:13px">Full name</label>
    <input name="full_name" required minlength="2" maxlength="160" autocomplete="name" style="box-sizing:border-box;width:100%;padding:11px;border:1px solid #d0d5dd;border-radius:8px">
    <label style="display:block;margin:10px 0 4px;font-size:13px">Email address (or enter a phone number below)</label>
    <input name="email" type="email" maxlength="320" autocomplete="email" style="box-sizing:border-box;width:100%;padding:11px;border:1px solid #d0d5dd;border-radius:8px">
    <label style="display:block;margin:10px 0 4px;font-size:13px">Phone number</label>
    <input name="phone" type="tel" maxlength="40" autocomplete="tel" style="box-sizing:border-box;width:100%;padding:11px;border:1px solid #d0d5dd;border-radius:8px">
    <label style="display:flex;gap:8px;align-items:flex-start;margin:14px 0;font-size:12px;color:#475467">
      <input name="consent" type="checkbox" required style="margin-top:2px">
      I agree that the business may use these contact details to respond to my order request.
    </label>
    <button type="submit" style="width:100%;padding:12px;border:0;border-radius:8px;background:#3158d5;color:white;font-weight:600;cursor:pointer">I've submitted my order</button>
    <p id="aderova-lead-status" role="status" aria-live="polite" style="margin:10px 0 0;font-size:13px"></p>
  </form>
</section>

<script>
(function () {
  var KEY = ${JSON.stringify(writeKey)};
  var ENDPOINT = ${JSON.stringify(endpoint)};
  var PUBLIC_KEY = ${JSON.stringify(publishableKey)};
  var PIXEL_ID = ${JSON.stringify(pixelId.trim())};
  var FORM_LABEL = ${JSON.stringify(formLabel.trim())};
  var form = document.getElementById('aderova-lead-form');
  var status = document.getElementById('aderova-lead-status');
  if (!form || form.dataset.aderovaReady === '1') return;
  form.dataset.aderovaReady = '1';
  function makeId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) {
      var r = Math.random() * 16 | 0;
      return (ch === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  var submissionId = makeId();
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    var values = new FormData(form);
    var email = String(values.get('email') || '').trim();
    var phone = String(values.get('phone') || '').trim();
    if (!email && !phone) {
      status.textContent = 'Please enter an email address or phone number.';
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Submitting…';
    status.textContent = '';
    var query = new URLSearchParams(window.location.search);
    var payload = {
      write_key: KEY,
      submission_id: submissionId,
      form_label: FORM_LABEL,
      full_name: String(values.get('full_name') || '').trim(),
      email: email || null,
      phone: phone || null,
      consent: values.get('consent') === 'on',
      landing_page: window.location.href.split('?')[0],
      utm_source: query.get('utm_source'),
      utm_medium: query.get('utm_medium'),
      utm_campaign: query.get('utm_campaign'),
      utm_content: query.get('utm_content'),
      utm_term: query.get('utm_term'),
      click_id: query.get('fbclid')
    };
    try {
      var response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': PUBLIC_KEY },
        body: JSON.stringify(payload)
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not record your details. Please try again.');
      var pixelEventKey = 'aderova_pixel_lead_' + submissionId;
      var alreadyTracked = false;
      try { alreadyTracked = window.sessionStorage.getItem(pixelEventKey) === '1'; } catch (_) {}
      if (!alreadyTracked && typeof window.fbq === 'function') {
        window.fbq('trackSingle', PIXEL_ID, 'Lead');
        try { window.sessionStorage.setItem(pixelEventKey, '1'); } catch (_) {}
      }
      form.innerHTML = '<p style="margin:0;color:#067647;font-weight:600">Thank you. Your order request has been recorded.</p>';
    } catch (error) {
      status.textContent = error && error.message ? error.message : 'Something went wrong. Please try again.';
      button.disabled = false;
      button.textContent = "I've submitted my order";
    }
  });
})();
</script>`;
}

export function AnalyticsPage({ mode }: { mode: 'agency' | 'portal' }) {
  const outlet = useOutletContext<PortalContext | undefined>();
  const { agency } = useAuth();
  const clients = useClients();
  const [selectedClient, setSelectedClient] = useState('');
  const clientId = mode === 'portal' ? outlet?.access.organization.id : selectedClient || clients.data?.[0]?.id;
  const clientName = mode === 'portal' ? outlet?.access.organization.name : clients.data?.find((c) => c.id === clientId)?.name;
  const canRotateKey = mode === 'portal' ? outlet?.access.membership.role === 'client_owner' : ['agency_owner', 'agency_admin'].includes(agency?.membership.role ?? '');
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [label, setLabel] = useState('Main website');
  const [domain, setDomain] = useState('');
  const [newSite, setNewSite] = useState<NewSite | null>(null);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();

  const sites = useQuery({
    queryKey: ['website-tracking-sites', clientId], enabled: Boolean(clientId),
    queryFn: async (): Promise<Site[]> => {
      const { data, error } = await supabase.from('website_tracking_sites').select('id,client_org_id,label,domain,is_active,created_at').eq('client_org_id', clientId as string).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const summary = useQuery({
    queryKey: ['website-analytics-summary', clientId, from, to], enabled: Boolean(clientId && from && to && from <= to),
    queryFn: async (): Promise<Summary> => {
      const { data, error } = await supabase.rpc('website_analytics_summary', { p_client_org: clientId as string, p_from: from, p_to: to });
      if (error) throw new Error(error.message);
      return { ...EMPTY, ...(data as unknown as Partial<Summary>) };
    },
  });
  const createSite = useMutation({
    mutationFn: async (): Promise<NewSite> => {
      if (!clientId) throw new Error('Choose a client workspace.');
      const { data, error } = await supabase.rpc('create_website_tracking_site', { p_client_org: clientId, p_label: label.trim(), p_domain: domain.trim().toLowerCase() });
      if (error) throw new Error(error.message);
      const created = data?.[0];
      if (!created) throw new Error('The tracking site could not be created.');
      return created;
    },
    onSuccess: async (created) => {
      setNewSite(created); setDomain(''); setNotice('Tracking site created. Copy the installation snippet now; the site key is shown only once.');
      await queryClient.invalidateQueries({ queryKey: ['website-tracking-sites', clientId] });
    },
  });
  const endpoint = env ? `${env.VITE_SUPABASE_URL}/functions/v1/website-analytics` : '';
  const leadEndpoint = env ? `${env.VITE_SUPABASE_URL}/functions/v1/website-lead` : '';
  const [pixelId, setPixelId] = useState('905633232612198');
  const [formUrl, setFormUrl] = useState('https://form.hqyannis.com/iframe/01a2416d-ec06-75d9-a2ce-9bcd2904ca37');
  const [formLabel, setFormLabel] = useState('Main order form');
  const rotateSite = useMutation({
    mutationFn: async (siteId: string): Promise<NewSite> => {
      const { data, error } = await supabase.rpc('rotate_website_tracking_key', { p_site_id: siteId });
      if (error) throw new Error(error.message);
      const rotated = data?.[0];
      if (!rotated) throw new Error('The tracking key could not be rotated.');
      return rotated;
    },
    onSuccess: (rotated) => { setNewSite(rotated); setNotice('Tracking key rotated. The previous key is now invalid. Copy and reinstall the new snippet.'); },
  });
  const snippet = useMemo(() => newSite && endpoint && env ? trackingSnippet(newSite.write_key, endpoint, env.VITE_SUPABASE_PUBLISHABLE_KEY) : '', [newSite, endpoint]);
  const leadSnippet = useMemo(() => newSite && leadEndpoint && env && pixelId.trim() && formUrl.trim()
    ? leadConversionSnippet(newSite.write_key, leadEndpoint, env.VITE_SUPABASE_PUBLISHABLE_KEY, pixelId, formUrl, formLabel)
    : '', [newSite, leadEndpoint, pixelId, formUrl, formLabel]);
  const data = summary.data ?? EMPTY;
  const maxViews = Math.max(1, ...data.top_pages.map((x) => x.views ?? 0));
  const maxSources = Math.max(1, ...data.sources.map((x) => x.visits ?? 0));

  async function copy(text: string, success: string) {
    try { await navigator.clipboard.writeText(text); setNotice(success); }
    catch { setNotice('Clipboard access was blocked. Select and copy the text manually.'); }
  }

  return <>
    <PageHeader title="Website Analytics" description="Measure website visits, page performance and campaign traffic without collecting personal details." />
    {mode === 'agency' ? <div className="mb-4 max-w-sm"><Select label="Client workspace" value={clientId ?? ''} onChange={(e) => { setSelectedClient(e.target.value); setNewSite(null); }}><option value="">Choose a client</option>{(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div> : null}
    {!clientId ? <Card><EmptyState icon="insights" title="Choose a client workspace" description="Select a client to configure tracking and view website analytics." /></Card> : <>
      <Card className="mb-4 p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-navy">Tracking installation</h2><p className="mt-1 text-sm text-muted">Connect {clientName ?? 'this workspace'} website using a domain-specific key.</p></div><span className="rounded-full bg-cloud px-3 py-1 text-xs text-muted">No raw IP or fingerprinting</span></div>
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); createSite.mutate(); }}>
          <Input label="Website name" value={label} onChange={(e) => setLabel(e.target.value)} required minLength={2} maxLength={100} />
          <Input label="Domain (hostname only)" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" required pattern="[A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9]" />
          <Button type="submit" loading={createSite.isPending} disabled={!label.trim() || !domain.trim()}>Create tracking key</Button>
        </form>
        {createSite.isError ? <p role="alert" className="mt-3 text-sm text-danger">{createSite.error.message}</p> : null}
        {newSite ? <div className="mt-4 rounded-xl border border-cobalt/20 bg-cobalt-subtle/30 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold text-navy">One-time site key</p><p className="mt-1 text-xs text-muted">Keep this key private. It cannot be viewed again after leaving this screen.</p></div><Button size="md" variant="secondary" onClick={() => void copy(newSite.write_key, 'Site key copied.')}>Copy key</Button></div><code className="mt-2 block break-all rounded-lg bg-white p-3 text-xs text-ink">{newSite.write_key}</code><div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-navy">Install this snippet before the closing body tag</p><Button size="md" onClick={() => void copy(snippet, 'Tracking snippet copied.')}>Copy installation snippet</Button></div><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-navy p-3 text-xs text-white">{snippet}</pre></div> : null}
        {rotateSite.isError ? <p role="alert" className="mt-3 text-sm text-danger">{rotateSite.error.message}</p> : null}{notice ? <p role="status" className="mt-3 text-sm text-muted">{notice}</p> : null}
        <div className="mt-4 border-t border-line pt-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Registered websites</p>{sites.isLoading ? <p className="text-sm text-muted">Loading sites…</p> : sites.isError ? <ErrorState message={sites.error.message} onRetry={() => void sites.refetch()} /> : sites.data?.length ? <div className="flex flex-wrap gap-2">{sites.data.map((site) => <div key={site.id} className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"><span className="min-w-0"><strong>{site.label}</strong><span className="ml-2 text-muted">{site.domain}</span></span>{canRotateKey ? <Button size="md" className="min-h-8 px-2 text-xs" variant="ghost" loading={rotateSite.isPending} onClick={() => { if (window.confirm(`Rotate the tracking key for ${site.domain}? The old key will stop working.`)) rotateSite.mutate(site.id); }}>Rotate key</Button> : null}</div>)}</div> : <p className="text-sm text-muted">No websites connected yet.</p>}</div>
      </Card>
      <Card className="mb-4 p-5">
        <h2 className="font-semibold text-navy">Embedded form and Meta Pixel lead tracking</h2>
        <p className="mt-1 text-sm text-muted">This workaround records a CRM lead only after the visitor confirms the external form was submitted and provides contact details. It does not claim that payment was completed.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input label="Form / iframe name" value={formLabel} onChange={(e) => setFormLabel(e.target.value)} placeholder="e.g. Main order form" maxLength={100} />
          <Input label="Form iframe URL" value={formUrl} onChange={(e) => setFormUrl(e.target.value)} placeholder="https://form.example.com/iframe/..." />
          <Input label="Meta Pixel ID" value={pixelId} onChange={(e) => setPixelId(e.target.value)} placeholder="905633232612198" />
        </div>
        <p className="mt-2 text-xs text-muted">Use this same client website key for forms on this website. Change the form name and iframe URL, then copy a separate snippet for each form. Leads from every form stay under the selected client workspace.</p>
        {newSite ? <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div><p className="text-sm font-semibold text-navy">Conversion installation snippet</p><p className="text-xs text-muted">Replace the existing iframe embed with this block. Keep the normal website analytics snippet installed too.</p></div>
            <Button size="md" onClick={() => void copy(leadSnippet, 'Form and conversion snippet copied.')} disabled={!leadSnippet}>Copy conversion snippet</Button>
          </div>
          <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-navy p-3 text-xs text-white">{leadSnippet}</pre>
        </> : <p className="mt-4 rounded-lg bg-cloud p-3 text-sm text-muted">To generate a secure conversion snippet for your existing website, use **Rotate key** beside its registered domain above. This invalidates the old site key, so reinstall the new website analytics snippet and this conversion snippet together.</p>}
        <p className="mt-3 text-xs text-muted">The Pixel Lead event fires only after the CRM successfully records the lead. Your existing Pixel base code should remain installed; this snippet does not install a second Pixel base code.</p>
      </Card>
      <Card className="mb-4 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="font-semibold text-navy">Traffic overview</h2><p className="text-xs text-muted">UTC reporting dates · up to 366 days</p></div><div className="grid gap-3 sm:grid-cols-2 sm:w-[420px]"><Input label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><Input label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div></div></Card>
      {summary.isError ? <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} /> : <>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><KpiCard label="Pageviews" value={formatNumber(data.pageviews)} icon="visibility" loading={summary.isLoading} /><KpiCard label="Sessions" value={formatNumber(data.sessions)} icon="browse_activity" loading={summary.isLoading} /><KpiCard label="Visitors" value={formatNumber(data.visitors)} icon="group" hint="Anonymous browser IDs" loading={summary.isLoading} /><KpiCard label="Connected sites" value={formatNumber(data.sites)} icon="language" loading={summary.isLoading} /></div>
        <div className="mb-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]"><Card className="p-5"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold text-navy">Daily pageviews</h2><Button size="md" variant="secondary" disabled={!data.daily.length} onClick={() => exportDailyCsv(data.daily, from, to)}>Export CSV</Button></div>{data.daily.length ? <div className="h-64 w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.daily} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}><CartesianGrid stroke="#E5E9F0" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={25} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><Tooltip /><Bar dataKey="pageviews" name="Pageviews" fill="#3158D5" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div> : <EmptyState icon="bar_chart" title="No website traffic yet" description="Install the tracking snippet and visit your website to see pageviews here." />}</Card>
          <Card className="p-5"><h2 className="mb-4 font-semibold text-navy">Traffic sources</h2>{data.sources.length ? <div className="space-y-4">{data.sources.map((row) => <div key={row.source}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate text-ink">{row.source}</span><strong className="text-navy">{formatNumber(row.visits ?? 0)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-cloud"><div className="h-full rounded-full bg-teal" style={{ width: `${Math.max(2, ((row.visits ?? 0) / maxSources) * 100)}%` }} /></div></div>)}</div> : <p className="text-sm text-muted">Traffic sources will appear after the first pageviews are recorded.</p>}</Card></div>
        <Card className="p-5"><h2 className="mb-4 font-semibold text-navy">Top pages</h2>{data.top_pages.length ? <div className="space-y-3">{data.top_pages.map((row) => <div key={row.page_path}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="min-w-0 truncate text-ink">{row.page_path}</span><strong className="shrink-0 text-navy">{formatNumber(row.views ?? 0)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-cloud"><div className="h-full rounded-full bg-cobalt" style={{ width: `${Math.max(2, ((row.views ?? 0) / maxViews) * 100)}%` }} /></div></div>)}</div> : <p className="text-sm text-muted">Your most visited pages will appear here.</p>}</Card>
      </>}
      <p className="mt-4 text-xs text-muted">Analytics uses anonymous visitor and session identifiers stored in the browser. It does not collect names, email addresses, raw IP addresses or advertising identifiers. Follow applicable privacy and consent requirements for your website.</p>
    </>}
  </>;
}
