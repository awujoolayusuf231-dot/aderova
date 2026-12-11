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

export function MediaBuyerPortfolio() {
  return (
    <main className="min-h-screen bg-white text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Logo />
          <nav className="flex items-center gap-3">
            <a href="#capabilities" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Capabilities</a>
            <a href="#work" className="hidden text-sm font-semibold text-muted hover:text-navy sm:inline">Work sample</a>
            <Link to="/sign-in" className="rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-700">CRM sign in</Link>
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

      <section className="border-y border-line bg-white py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-cobalt">Verified reporting snapshot</p>
          <h2 className="mt-3 max-w-2xl font-display text-3xl font-extrabold text-navy sm:text-4xl">Meta Ads performance data tracked in Aderova Pulse.</h2>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-muted">Aggregated from API-sourced ad reporting records in the CRM across 24 campaigns, covering 18 November–11 December 2026. These are combined platform-reported figures, not the result of one campaign or one client.</p>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['₦285,988.01', 'Reported ad spend'],
              ['77,531', 'Impressions'],
              ['67,530', 'Reported reach'],
              ['2,058', 'Clicks'],
              ['45', 'Platform conversions'],
            ].map(([value, label]) => <div key={label} className="rounded-xl border border-line bg-cloud p-4"><p className="text-xl font-extrabold tabular-nums text-navy sm:text-2xl">{value}</p><p className="mt-2 text-xs leading-5 text-muted">{label}</p></div>)}
          </div>
          <p className="mt-4 text-xs leading-5 text-muted">Additional API-reported leads: 20. Metrics are aggregated across multiple campaigns and may use different attribution settings. Platform conversions are not independently verified purchases or revenue. Reach is summed from reported campaign/ad rows and is not deduplicated across campaigns. Client identities and account details are intentionally withheld.</p>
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
        <Link to="/sign-in" className="mt-8 inline-flex rounded-lg bg-white px-5 py-3 text-sm font-bold text-navy hover:bg-blue-50">View the CRM sign-in</Link>
      </section>
      <footer className="border-t border-line bg-white px-5 py-7 text-center text-xs text-muted">
        © {new Date().getFullYear()} Awujoola Yusuf Babatunde • Media Buyer Portfolio
      </footer>
    </main>
  );
}
