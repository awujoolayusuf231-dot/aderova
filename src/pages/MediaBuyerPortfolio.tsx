import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/ui/Logo';

const capabilities = [
  { icon: 'campaign', title: 'Campaign execution', body: 'Campaign structure, objective selection, ad set organisation and launch checks.' },
  { icon: 'groups', title: 'Audience strategy', body: 'Audience research, targeting hypotheses, retargeting structure and testing plans.' },
  { icon: 'monitoring', title: 'Performance optimisation', body: 'Monitor delivery and key metrics, identify weak points and make evidence-led adjustments.' },
  { icon: 'account_balance_wallet', title: 'Budget monitoring', body: 'Track spend against agreed budgets and flag pacing or efficiency concerns early.' },
  { icon: 'query_stats', title: 'Analytics & reporting', body: 'Translate campaign data into clear insights, next steps and client-friendly reports.' },
  { icon: 'tune', title: 'Measurement mindset', body: 'Use tracking and conversion signals to understand what is working before scaling.' },
];

const workflow = [
  ['01', 'Understand the brief', 'Clarify the offer, audience, conversion goal, budget and success measures.'],
  ['02', 'Plan and launch', 'Build a structured campaign, confirm tracking and check creative, links and placements.'],
  ['03', 'Measure and improve', 'Review results, test deliberate changes and document what the data is showing.'],
  ['04', 'Report clearly', 'Summarise spend, outcomes, learnings and the next optimisation priorities.'],
];

type PortfolioStats = {
  spend: number; impressions: number; reach: number; clicks: number;
  leads: number; conversions: number; first_date: string | null;
  last_date: string | null; last_updated_at: string | null;
};

const PORTFOLIO_STATS_URL = 'https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/portfolio-stats';

export function MediaBuyerPortfolio() {
  const [stats, setStats] = useState<PortfolioStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const loadStats = async () => {
      try {
        const response = await fetch(PORTFOLIO_STATS_URL, { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not load portfolio metrics.');
        const data = await response.json();
        if (active) {
          setStats(data);
          setStatsError(false);
        }
      } catch {
        if (active) setStatsError(true);
      }
    };
    void loadStats();
    const interval = window.setInterval(() => void loadStats(), 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const copyPortfolioLink = async () => {
    try {
      await navigator.clipboard.writeText('https://aderovapulse.vercel.app/media-buyer');
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const formatNumber = (value: number) => new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 }).format(value ?? 0);
  const formatSpend = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value ?? 0);

  return (
    <main className="min-h-screen bg-white text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Logo />
          <nav className="flex items-center gap-3">
            <a href="#capabilities" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Capabilities</a>
            <a href="#work" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Work sample</a>
            <a href="#case-studies" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Case studies</a>
            <a href="#campaign-strategy" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Strategy</a>
            <a href="#cv" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">CV</a>
            <button type="button" onClick={copyPortfolioLink} className="rounded-lg border border-cobalt bg-cobalt px-3 py-2.5 text-xs font-bold text-white hover:bg-cobalt-hover sm:px-4 sm:text-sm">{copied ? 'Link copied!' : 'Copy portfolio link'}</button>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden bg-navy text-white">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-cobalt/25 blur-3xl" />
        <div className="absolute -bottom-36 left-1/3 h-80 w-80 rounded-full bg-teal/15 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
          <div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[.18em] text-blue-100">
              <span className="h-2 w-2 rounded-full bg-teal" /> Remote media buyer portfolio
            </p>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight sm:text-5xl lg:text-6xl">
              Awujoola Yusuf <span className="text-[#9DB2FF]">Babatunde</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/75">
              Media buying, campaign performance and marketing analytics — focused on structured execution, careful budget monitoring and decisions guided by data.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#work" className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 font-semibold text-navy hover:bg-blue-50">Explore my work <span aria-hidden="true">↘</span></a>
              <a href="#capabilities" className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-5 py-3 font-semibold text-white hover:bg-white/10">View capabilities</a>
            </div>
            <p className="mt-8 text-xs text-white/50">Open portfolio • No account required</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/[.07] p-6 shadow-2xl backdrop-blur sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-200">My approach</p>
            <div className="mt-6 space-y-5">
              {[
                ['Strategy first', 'Start with the business goal, not just the ad settings.'],
                ['Measure properly', 'Use tracking and campaign data to understand outcomes.'],
                ['Optimise deliberately', 'Test, learn and make changes with a clear reason.'],
                ['Communicate clearly', 'Keep stakeholders informed with useful reporting.'],
              ].map(([title, body]) => (
                <div key={title} className="flex gap-4">
                  <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cobalt text-sm font-bold">✓</span>
                  <div><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm leading-6 text-white/65">{body}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="capabilities" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">What I can contribute</p>
          <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">Campaign management with a measurement mindset.</h2>
          <p className="mt-4 leading-7 text-muted">A practical mix of paid social execution, analysis and communication to help teams understand campaign performance and decide what to do next.</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((item) => (
            <article key={item.title} className="rounded-xl border border-line bg-white p-6 shadow-card transition hover:-translate-y-1 hover:shadow-raised">
              <span className="material-symbols-outlined text-3xl text-cobalt" aria-hidden="true">{item.icon}</span>
              <h3 className="mt-4 text-lg font-bold text-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          {['Meta Ads', 'Campaign reporting', 'Audience research', 'A/B testing', 'Budget pacing', 'Marketing analytics', 'Conversion tracking'].map((skill) => (
            <span key={skill} className="rounded-full bg-cloud px-3 py-2 text-xs font-semibold text-navy">{skill}</span>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Live reporting snapshot</p>
              <h2 className="mt-3 max-w-2xl font-display text-2xl font-extrabold text-navy sm:text-4xl">Meta Ads performance tracked in Aderova Pulse.</h2>
            </div>
            <span className="text-xs text-muted">{stats?.last_updated_at ? `Data last synced: ${new Date(stats.last_updated_at).toLocaleString()}` : 'Connecting to live reporting…'}</span>
          </div>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">Aggregated API-reported results across connected Meta ad reporting records for the most recent 90 days. These are combined figures, not the result of one campaign or one client.</p>
          <div className="mt-7 grid min-w-0 grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
            {[
              [stats ? formatSpend(stats.spend) : '—', 'Reported ad spend'],
              [stats ? formatNumber(stats.impressions) : '—', 'Impressions'],
              [stats ? formatNumber(stats.reach) : '—', 'Reported reach*'],
              [stats ? formatNumber(stats.clicks) : '—', 'Clicks'],
              [stats ? formatNumber(stats.conversions) : '—', 'Platform conversions'],
            ].map(([value, label]) => <div key={label} className="min-w-0 rounded-xl border border-line bg-cloud p-3 sm:p-4">
              <p className="break-words text-[clamp(1rem,3.8vw,1.5rem)] font-extrabold leading-tight tabular-nums text-navy">{value}</p>
              <p className="mt-2 text-xs leading-5 text-muted">{label}</p>
            </div>)}
          </div>
          <div className="mt-4 flex flex-col gap-1 text-xs leading-5 text-muted">
            <p>{stats ? `Also ${formatNumber(stats.leads)} platform-reported leads.` : statsError ? 'Live metrics are temporarily unavailable. Please refresh later.' : 'Loading current reporting metrics…'} Data refreshes on this page every minute; Meta account data is synced by Aderova every five minutes.</p>
            <p>*Reach is summed across ad records and is not deduplicated across campaigns. Platform conversions are not independently verified purchases or revenue. Client names and account identifiers are not published.</p>
          </div>
        </div>
      </section>

      <section id="work" className="bg-cloud py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Featured project</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">Aderova Pulse — campaign operations & reporting CRM</h2>
            <p className="mt-4 leading-7 text-muted">I built and worked on Aderova Pulse, an agency CRM designed to organise advertising accounts, campaigns and performance reporting across client workspaces.</p>
            <p className="mt-4 leading-7 text-muted">The CRM also consolidates API-sourced Meta ad metrics. The reporting snapshot on this page is aggregated across campaigns and deliberately excludes client names and account identifiers.</p>
          </div>
          <div className="mt-10 grid overflow-hidden rounded-2xl border border-line bg-white shadow-card lg:grid-cols-[1fr_1fr]">
            <div className="bg-navy p-7 text-white sm:p-10">
              <div className="flex items-center justify-between"><Logo tone="light" /><span className="rounded-full bg-teal/20 px-3 py-1 text-xs font-semibold text-teal-200">Live application</span></div>
              <div className="mt-10 rounded-xl border border-white/10 bg-white/[.06] p-5">
                <p className="text-xs uppercase tracking-[.16em] text-white/50">Campaign workspace</p>
                <div className="mt-5 grid grid-cols-3 gap-3">
                  {['Ad accounts', 'Campaigns', 'Reports'].map((label) => <div key={label} className="rounded-lg bg-white/10 p-3"><div className="mb-3 h-1.5 w-8 rounded-full bg-teal" /><p className="text-xs font-semibold">{label}</p></div>)}
                </div>
                <div className="mt-5 space-y-2">{[80, 55, 68].map((width, i) => <div key={i} className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#8DA6FF]" style={{ width: width + '%' }} /></div>)}</div>
              </div>
              <p className="mt-5 text-xs leading-5 text-white/50">Illustrative interface visual. No client performance figures or results are represented here.</p>
            </div>
            <div className="p-7 sm:p-10">
              <h3 className="text-xl font-extrabold text-navy">What the project demonstrates</h3>
              <ul className="mt-6 space-y-4 text-sm leading-6 text-muted">
                {[
                  'Connecting and organising advertising accounts for client workspaces.',
                  'Keeping campaign information and performance data in one operational view.',
                  'Supporting campaign monitoring, reporting and agency workflows.',
                  'Building with account separation and access controls in mind.',
                ].map((point) => <li key={point} className="flex gap-3"><span className="font-bold text-success">✓</span><span>{point}</span></li>)}
              </ul>
              <a href="https://aderovapulse.vercel.app/" target="_blank" rel="noreferrer" className="mt-8 inline-flex items-center gap-2 rounded-lg bg-cobalt px-5 py-3 text-sm font-semibold text-white hover:bg-cobalt-hover">Open Aderova Pulse <span aria-hidden="true">↗</span></a>
              <p className="mt-3 text-xs leading-5 text-muted">The CRM is a private application. Sign-in is required; this public portfolio does not expose client accounts, ad spend or customer data.</p>
            </div>
          </div>
        </div>
      </section>


      <section id="case-studies" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Selected case studies</p>
          <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">Practical work, clearly explained.</h2>
          <p className="mt-4 leading-7 text-muted">A look at the systems and workflows I have worked on. I separate demonstrated product work from advertising outcomes so recruiters can assess the evidence honestly.</p>
        </div>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-line bg-white p-7 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-full bg-cloud px-3 py-1 text-xs font-bold text-cobalt">CRM / Marketing analytics</span>
              <span className="text-xs font-semibold text-muted">Aderova Pulse</span>
            </div>
            <h3 className="mt-5 text-xl font-extrabold text-navy">Building a central campaign reporting workspace</h3>
            <p className="mt-3 text-sm leading-6 text-muted">Challenge: advertising activity and performance information can be spread across separate platform accounts and client workspaces.</p>
            <p className="mt-3 text-sm leading-6 text-muted">Work: contributed to a CRM that connects advertising accounts, organises campaign data, tracks spend and presents performance information for review.</p>
            <p className="mt-3 text-sm leading-6 text-muted">What it demonstrates: product thinking, campaign data organisation, reporting workflows and care around separating public portfolio information from private client data.</p>
            <a href="https://aderovapulse.vercel.app/" target="_blank" rel="noreferrer" className="mt-6 inline-flex text-sm font-bold text-cobalt underline">Explore the CRM ↗</a>
          </article>
          <article className="rounded-2xl border border-line bg-white p-7 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-full bg-cloud px-3 py-1 text-xs font-bold text-cobalt">Paid social / Reporting</span>
              <span className="text-xs font-semibold text-muted">Meta Ads workflow</span>
            </div>
            <h3 className="mt-5 text-xl font-extrabold text-navy">Turning campaign metrics into reviewable insights</h3>
            <p className="mt-3 text-sm leading-6 text-muted">Objective: make campaign delivery and performance information easier to monitor in one place.</p>
            <p className="mt-3 text-sm leading-6 text-muted">Work: use API-sourced Meta reporting data in Aderova Pulse to review spend, impressions, reach, clicks, leads and platform-reported conversions.</p>
            <p className="mt-3 text-sm leading-6 text-muted">Evidence note: the live snapshot above combines records across connected reporting data. It is not a single-client case result, and platform conversions are not independently verified sales.</p>
          </article>
          <article className="rounded-2xl border border-line bg-white p-7 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-full bg-cloud px-3 py-1 text-xs font-bold text-cobalt">E-commerce</span>
              <span className="text-xs font-semibold text-muted">Shopify & web operations</span>
            </div>
            <h3 className="mt-5 text-xl font-extrabold text-navy">Supporting the customer journey beyond the ad</h3>
            <p className="mt-3 text-sm leading-6 text-muted">Experience: Shopify store development and e-commerce operations, including product organisation, store structure, website content and customer-facing improvements.</p>
            <p className="mt-3 text-sm leading-6 text-muted">Why it matters for media buying: campaign performance depends on more than the ad itself. Landing-page clarity, product presentation and the checkout journey all influence what happens after a click.</p>
            <p className="mt-3 text-xs leading-5 text-muted">No client names, private screenshots or unverified conversion lifts are claimed in this summary.</p>
          </article>
          <article className="rounded-2xl border border-line bg-cloud p-7">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-cobalt">How I report</p>
            <h3 className="mt-4 text-xl font-extrabold text-navy">Metrics with context, not vanity numbers.</h3>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-muted">
              <li>• Delivery: spend, impressions and reach.</li>
              <li>• Engagement: clicks and click-through behaviour where available.</li>
              <li>• Outcomes: leads and platform-reported conversions, with attribution limitations stated.</li>
              <li>• Next steps: what to test, what to monitor and what evidence is needed before scaling.</li>
            </ul>
          </article>
        </div>
      </section>


      <section id="campaign-strategy" className="border-y border-line bg-cloud py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Meta Ads campaign strategy & audit</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">A repeatable framework for better campaign decisions.</h2>
            <p className="mt-4 leading-7 text-muted">I connect the business objective to the audience, offer, creative, landing page and measurement plan. This framework is an illustrative planning example, not a claim that this exact budget split or campaign outcome has been executed.</p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[
              ['01', 'Objective & offer', 'Define the primary outcome, conversion event, offer, customer problem and success measures.'],
              ['02', 'Campaign structure', 'Review objective, naming, campaign/ad set/ad organisation, placements and delivery settings.'],
              ['03', 'Audience research', 'Build cold, warm and retargeting hypotheses from customer knowledge and available first-party signals.'],
              ['04', 'Creative testing', 'Test distinct angles, hooks, formats and calls to action. Change one meaningful variable at a time where practical.'],
              ['05', 'Landing page & tracking', 'Check message match, mobile usability, page speed, form or checkout flow, Pixel/CAPI signals and event configuration.'],
              ['06', 'Optimisation & reporting', 'Review spend, CPM, CTR, CPC, frequency and cost per result alongside lead quality or verified business outcomes. Document learnings.'],
            ].map(([number, title, body]) => (
              <article key={number} className="rounded-xl border border-line bg-white p-6 shadow-card">
                <p className="font-mono text-sm font-bold text-cobalt">{number}</p>
                <h3 className="mt-3 font-bold text-navy">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
              </article>
            ))}
          </div>
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <article className="rounded-2xl border border-line bg-white p-7">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-cobalt">Illustrative budget planning</p>
              <h3 className="mt-3 text-xl font-extrabold text-navy">Example allocation for a test campaign</h3>
              <p className="mt-2 text-sm leading-6 text-muted">A starting hypothesis only. Actual allocation depends on objective, budget, audience, sales cycle and account evidence.</p>
              <div className="mt-6 space-y-4">
                {[
                  ['70%', 'Core campaign', 'Validated audience and creative combinations.'],
                  ['20%', 'Testing', 'New creative angles, formats or audience hypotheses.'],
                  ['10%', 'Retargeting', 'Eligible warm audiences where volume and consent allow.'],
                ].map(([share, title, body]) => (
                  <div key={title}>
                    <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-bold text-navy">{title}</h4><span className="text-sm font-extrabold tabular-nums text-cobalt">{share}</span></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-cloud"><div className="h-full rounded-full bg-cobalt" style={{ width: share }} /></div>
                    <p className="mt-1 text-xs leading-5 text-muted">{body}</p>
                  </div>
                ))}
              </div>
            </article>
            <article className="rounded-2xl border border-line bg-white p-7">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-cobalt">Creative testing matrix</p>
              <h3 className="mt-3 text-xl font-extrabold text-navy">Test different reasons to pay attention</h3>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead><tr className="border-b border-line text-xs text-muted"><th className="pb-3 pr-3">Angle</th><th className="pb-3 pr-3">Creative idea</th><th className="pb-3">What to learn</th></tr></thead>
                  <tbody className="divide-y divide-line text-muted">
                    <tr><td className="py-3 pr-3 font-semibold text-navy">Problem</td><td className="py-3 pr-3">Show a recognisable customer pain point.</td><td className="py-3">Does the message resonate?</td></tr>
                    <tr><td className="py-3 pr-3 font-semibold text-navy">Benefit</td><td className="py-3 pr-3">Demonstrate product or service value.</td><td className="py-3">Is the value clear?</td></tr>
                    <tr><td className="py-3 pr-3 font-semibold text-navy">Proof</td><td className="py-3 pr-3">Use substantiated reviews or demonstrations.</td><td className="py-3">Does evidence build trust?</td></tr>
                    <tr><td className="py-3 pr-3 font-semibold text-navy">Offer</td><td className="py-3 pr-3">Explain a genuine offer and its terms.</td><td className="py-3">Does the offer motivate action?</td></tr>
                  </tbody>
                </table>
              </div>
            </article>
          </div>
          <div className="mt-8 rounded-2xl border border-line bg-white p-7">
            <h3 className="text-lg font-extrabold text-navy">Campaign audit checklist</h3>
            <p className="mt-2 text-sm leading-6 text-muted">Checks to complete before recommending a major campaign change.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                'Objective matches the business goal',
                'Conversion event is configured and tested',
                'Pixel / Conversions API diagnostics reviewed',
                'Audience exclusions and overlap considered',
                'Creative, copy and destination are consistent',
                'Landing page works on mobile',
                'Budget and spend pacing reviewed',
                'Frequency and delivery trends checked',
                'Lead quality or sales outcomes considered',
                'Changes and learning documented',
              ].map((item) => <div key={item} className="flex items-start gap-3 text-sm leading-5 text-muted"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-cobalt text-xs font-bold text-cobalt">✓</span>{item}</div>)}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">How I work</p>
          <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">A clear process from brief to insight.</h2>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-4">
          {workflow.map(([number, title, body]) => <article key={number} className="border-t-2 border-cobalt pt-5"><p className="font-mono text-sm font-bold text-cobalt">{number}</p><h3 className="mt-3 font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{body}</p></article>)}
        </div>
      </section>

      <section className="bg-navy px-5 py-16 text-center text-white sm:px-8">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-200">Open to remote opportunities</p>
        <h2 className="mx-auto mt-4 max-w-2xl font-display text-3xl font-extrabold sm:text-4xl">Let's make campaign decisions clearer and smarter.</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/65">Available to discuss remote media buying opportunities, campaign support and performance reporting.</p>
        <a href="mailto:hello@aderovapulse.vercel.app?subject=Media%20Buying%20Opportunity" className="mt-8 inline-flex rounded-lg bg-white px-5 py-3 text-sm font-bold text-navy hover:bg-blue-50">Contact me about an opportunity</a>
      </section>

      <section id="cv" className="cv-print-root mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="cv-no-print flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Curriculum vitae</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold text-navy sm:text-4xl">Professional profile & experience.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">A concise version of my CV is included here for recruiters. You can print or save this section as a PDF.</p>
          </div>
          <button type="button" onClick={() => window.print()} className="rounded-lg bg-cobalt px-5 py-3 text-sm font-bold text-white hover:bg-cobalt-hover">Download CV / Save as PDF</button>
        </div>
        <article className="mt-8 rounded-2xl border border-line bg-white p-6 shadow-card sm:p-10">
          <div className="border-b border-line pb-5">
            <h2 className="font-display text-2xl font-extrabold text-navy">AWUJOOLA YUSUF BABATUNDE</h2>
            <p className="mt-1 text-sm font-bold tracking-wide text-cobalt">MEDIA BUYER | PAID ADVERTISING | DIGITAL MARKETING</p>
            <p className="mt-3 text-sm text-muted">Lagos, Nigeria · 07073634507 · hello@aderovapulse.vercel.app</p>
            <a className="mt-1 inline-block text-sm font-semibold text-cobalt underline" href="https://www.linkedin.com/in/yusuf-babatunde-awujoola-305290439" target="_blank" rel="noreferrer">linkedin.com/in/yusuf-babatunde-awujoola-305290439</a>
          </div>
          <div className="mt-6 grid gap-7 md:grid-cols-[1.4fr_.8fr]">
            <div className="space-y-6">
              <section>
                <h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Professional summary</h3>
                <p className="mt-2 text-sm leading-6 text-muted">Digital marketing and e-commerce professional with 8+ years of experience across Shopify store development, e-commerce operations, content creation and digital growth support. Practical experience with Meta Ads workflows, campaign monitoring and performance reporting, supported by knowledge of landing pages, customer journeys, SEO and analytics. Building Aderova Pulse CRM to organise advertising performance data and make campaign reporting easier to interpret.</p>
              </section>
              <section>
                <h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Professional experience</h3>
                <div className="mt-3 space-y-4">
                  <div><div className="flex flex-wrap justify-between gap-2"><h4 className="text-sm font-bold text-navy">Independent E-commerce & Shopify Specialist</h4><span className="text-xs font-bold text-cobalt">2017–2025</span></div><p className="mt-1 text-sm leading-6 text-muted">Freelance / client projects. Developed and supported Shopify stores; handled store setup, product organisation, page structure and customer-facing improvements. Worked with Shopify, WooCommerce, WordPress, Elementor and Klaviyo, alongside SEO and conversion-focused store improvements.</p></div>
                  <div><div className="flex flex-wrap justify-between gap-2"><h4 className="text-sm font-bold text-navy">Content Writer & Digital Content Specialist</h4><span className="text-xs font-bold text-cobalt">2018–2025</span></div><p className="mt-1 text-sm leading-6 text-muted">Freelance / independent projects. Created articles, blog content, website copy and promotional content; applied SEO principles and audience-focused messaging for different brands and marketing objectives.</p></div>
                  <div><div className="flex flex-wrap justify-between gap-2"><h4 className="text-sm font-bold text-navy">Digital Marketing & Meta Ads Projects</h4><span className="text-xs font-bold text-cobalt">2024–2025</span></div><p className="mt-1 text-sm leading-6 text-muted">Practical project experience with Meta Ads campaign workflows, campaign monitoring and reviewing available performance metrics. Considered audience, creative, landing-page experience and lead or conversion tracking.</p></div>
                </div>
              </section>
              <section>
                <h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Selected project</h3>
                <h4 className="mt-2 text-sm font-bold text-navy">Aderova Pulse CRM · 2025</h4>
                <p className="mt-1 text-sm leading-6 text-muted">Building a campaign reporting CRM to organise advertising accounts, campaign metrics, spend and performance reporting in one workspace. The project demonstrates product development and reporting workflows; it is not presented as proof of client revenue or campaign outcomes.</p>
              </section>
            </div>
            <aside className="space-y-6">
              <section><h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Core skills</h3><ul className="mt-2 space-y-2 text-sm leading-5 text-muted">{['Meta Ads campaign setup and monitoring','Campaign performance tracking and reporting','Audience and market research','Ad spend and budget monitoring','Creative and landing-page coordination','E-commerce strategy and Shopify operations','SEO and content marketing','Marketing analytics and CRM workflows'].map((item) => <li key={item}>• {item}</li>)}</ul></section>
              <section><h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Tools & platforms</h3><p className="mt-2 text-sm leading-6 text-muted">Meta Ads Manager, Shopify, WordPress, WooCommerce, Elementor, Klaviyo, Google Analytics, SEO tools, Supabase, HTML, CSS and JavaScript.</p></section>
              <section><h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Education</h3><p className="mt-2 text-sm font-bold text-navy">Miva Open University</p><p className="text-sm text-muted">Computer Science · 200 Level · Currently studying</p></section>
              <section><h3 className="text-xs font-extrabold uppercase tracking-[.16em] text-navy">Work preference</h3><p className="mt-2 text-sm text-muted">Remote opportunities · Media Buyer · Paid Advertising Specialist · Digital Marketing Specialist</p></section>
            </aside>
          </div>
        </article>
      </section>

      <footer className="border-t border-line bg-white px-5 py-7 text-center text-xs text-muted">
        © {new Date().getFullYear()} Awujoola Yusuf Babatunde • Media Buyer Portfolio
      </footer>
    </main>
  );
}
