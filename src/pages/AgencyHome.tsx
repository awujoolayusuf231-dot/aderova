import { Link } from 'react-router';
import { BRAND } from '@/lib/brand';

const services = [
  { number: '01', title: 'Paid advertising & media buying', body: 'Campaign planning, audience research, launch management and ongoing optimisation across paid channels.' },
  { number: '02', title: 'Digital strategy & growth', body: 'Clear marketing plans that connect your offer, audience, creative, landing page and conversion goal.' },
  { number: '03', title: 'Creative & content support', body: 'Campaign messaging, content direction and creative testing designed around what the audience needs to hear.' },
  { number: '04', title: 'Analytics & reporting', body: 'Practical reporting that makes spend, leads and campaign performance easier to understand.' },
];

const pulseFeatures = [
  'Connect and organise advertising accounts',
  'Monitor campaign delivery and ad spend',
  'Keep leads and client activity organised',
  'Review performance metrics and reports',
  'Give agency teams and clients structured workspaces',
];

export function AgencyHome() {
  return (
    <main className="min-h-screen overflow-x-clip bg-white text-ink">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#101B35]/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="#top" className="flex items-center gap-3" aria-label="Aderova Digital home">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3158D5] text-lg font-black text-white">A</span>
            <span className="font-display text-sm font-extrabold uppercase tracking-[.15em]">ADEROVA <span className="text-[#9DB2FF]">DIGITAL</span></span>
          </a>
          <nav className="hidden items-center gap-7 text-sm font-semibold text-white/75 md:flex">
            <a href="#services" className="hover:text-white">Services</a>
            <a href="#pulse" className="hover:text-white">Aderova Pulse CRM</a>
            <a href="#process" className="hover:text-white">Our approach</a>
            <Link to="/media-buyer" className="hover:text-white">Portfolio</Link>
          </nav>
          <a href="https://aderovapulse.vercel.app/app" className="rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#101B35] transition hover:bg-blue-100">Open Aderova Pulse ↗</a>
        </div>
      </header>

      <section id="top" className="relative isolate overflow-hidden bg-[#101B35] text-white">
        <div className="absolute -right-40 -top-32 -z-10 h-[34rem] w-[34rem] rounded-full bg-[#3158D5]/30 blur-3xl" />
        <div className="absolute -bottom-52 left-1/4 -z-10 h-[30rem] w-[30rem] rounded-full bg-[#14A6A0]/20 blur-3xl" />
        <div className="mx-auto grid max-w-7xl gap-14 px-5 py-24 sm:px-8 sm:py-32 lg:grid-cols-[1.12fr_.88fr] lg:items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.07] px-4 py-2 text-xs font-bold uppercase tracking-[.18em] text-blue-100">
              <span className="h-2 w-2 rounded-full bg-[#14A6A0]" /> Digital growth, made measurable
            </p>
            <h1 className="mt-7 max-w-3xl font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl lg:text-7xl">
              We build your digital presence. <span className="text-[#9DB2FF]">We make performance visible.</span>
            </h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-white/70">
              Aderova Digital helps businesses plan and manage digital campaigns, strengthen their online presence and understand what their marketing data is telling them.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <a href="#services" className="rounded-lg bg-white px-6 py-3.5 text-sm font-bold text-[#101B35] transition hover:bg-blue-100">Explore our services <span aria-hidden="true">↗</span></a>
              <a href="#pulse" className="rounded-lg border border-white/25 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/10">Discover Aderova Pulse</a>
            </div>
            <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/15 pt-7 text-sm text-white/55">
              <span>Strategy-led campaigns</span><span>Campaign monitoring</span><span>Clearer reporting</span>
            </div>
          </div>

          <div className="rounded-3xl border border-white/15 bg-white/[.07] p-5 shadow-2xl backdrop-blur sm:p-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-5">
              <div><p className="text-xs font-bold uppercase tracking-[.18em] text-blue-200">The Aderova approach</p><p className="mt-1 text-lg font-bold">From campaign to clarity</p></div>
              <span className="rounded-full bg-[#14A6A0]/15 px-3 py-1 text-xs font-bold text-teal-200">Measure what matters</span>
            </div>
            <div className="mt-6 space-y-4">
              {[
                ['01', 'Plan with purpose', 'Set the audience, offer, objective and success measures.'],
                ['02', 'Execute with focus', 'Launch campaigns with structured testing and budget oversight.'],
                ['03', 'Track the signals', 'Bring campaign metrics and lead activity into view.'],
                ['04', 'Improve with insight', 'Use the evidence to guide the next decision.'],
              ].map(([n, title, body]) => <div key={n} className="flex gap-4 rounded-2xl border border-white/10 bg-[#0B1429]/45 p-4"><span className="font-mono text-sm font-bold text-[#9DB2FF]">{n}</span><div><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm leading-6 text-white/60">{body}</p></div></div>)}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-line bg-[#F5F7FC]">
        <div className="mx-auto grid max-w-7xl gap-5 px-5 py-8 sm:grid-cols-3 sm:px-8">
          <div><p className="text-sm font-extrabold text-navy">Digital strategy</p><p className="mt-1 text-sm text-muted">Start with the business objective.</p></div>
          <div><p className="text-sm font-extrabold text-navy">Media buying</p><p className="mt-1 text-sm text-muted">Manage campaigns with structure and intent.</p></div>
          <div><p className="text-sm font-extrabold text-navy">Performance visibility</p><p className="mt-1 text-sm text-muted">Make campaign data easier to act on.</p></div>
        </div>
      </section>

      <section id="services" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-xs font-extrabold uppercase tracking-[.2em] text-cobalt">What we do</p>
          <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight text-navy sm:text-5xl">Digital marketing that connects the work to the numbers.</h2>
          <p className="mt-5 text-base leading-7 text-muted">We bring planning, campaign execution and measurement together, so your marketing activity has a clear purpose and a way to evaluate progress.</p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {services.map((service) => <article key={service.number} className="group rounded-2xl border border-line bg-white p-7 transition hover:-translate-y-1 hover:shadow-raised sm:p-9"><p className="font-mono text-sm font-bold text-cobalt">{service.number}</p><h3 className="mt-7 text-xl font-extrabold text-navy">{service.title}</h3><p className="mt-3 max-w-lg text-sm leading-7 text-muted">{service.body}</p></article>)}
        </div>
      </section>

      <section id="pulse" className="overflow-hidden bg-[#101B35] py-20 text-white sm:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#9DB2FF]">Our in-house campaign CRM</p>
            <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight sm:text-5xl">Meet <span className="text-[#9DB2FF]">Aderova Pulse.</span> Every campaign. Every lead. Every result.</h2>
            <p className="mt-6 text-base leading-8 text-white/70">Aderova Pulse is the campaign operations and reporting CRM developed by Aderova Digital. It helps bring advertising accounts, campaign information, ad spend, leads and performance reporting into a more organised workspace.</p>
            <p className="mt-4 text-sm leading-7 text-white/55">We use the platform to support our agency workflows and structured client reporting. Access is currently private and invitation-based; it is not presented as an open self-service subscription.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="https://aderovapulse.vercel.app/app" className="rounded-lg bg-white px-5 py-3.5 text-sm font-bold text-navy hover:bg-blue-100">Open Aderova Pulse ↗</a>
              <Link to="/media-buyer" className="rounded-lg border border-white/25 px-5 py-3.5 text-sm font-bold text-white hover:bg-white/10">See reporting portfolio</Link>
            </div>
          </div>
          <div className="rounded-3xl border border-white/15 bg-white/[.06] p-5 sm:p-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-5"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-white/45">ADEROVA PULSE</p><h3 className="mt-1 text-xl font-extrabold">Campaign workspace</h3></div><span className="rounded-full bg-[#14A6A0]/15 px-3 py-1 text-xs font-bold text-teal-200">Private CRM</span></div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {['Ad accounts', 'Campaigns', 'Ad spend', 'Leads', 'Analytics', 'Reports'].map((item, i) => <div key={item} className="rounded-xl border border-white/10 bg-[#0B1429]/55 p-4"><div className="mb-4 flex h-8 w-8 items-center justify-center rounded-lg bg-[#3158D5]/30 text-sm font-bold text-[#B8C7FF]">{['↗', '◫', '₦', '◎', '⌁', '▤'][i]}</div><p className="text-sm font-bold">{item}</p><p className="mt-1 text-xs text-white/45">Organised in one workspace</p></div>)}
            </div>
            <div className="mt-5 rounded-xl border border-white/10 bg-[#0B1429]/55 p-5">
              <p className="text-xs font-bold uppercase tracking-[.14em] text-white/45">Designed to support</p>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {pulseFeatures.map((feature) => <li key={feature} className="flex gap-2 text-sm leading-6 text-white/75"><span className="text-teal-300">✓</span>{feature}</li>)}
              </ul>
            </div>
            <p className="mt-4 text-xs leading-5 text-white/40">Illustrative product overview, not a live dashboard or a promise of results.</p>
          </div>
        </div>
      </section>

      <section id="process" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-extrabold uppercase tracking-[.2em] text-cobalt">How we work</p>
          <h2 className="mt-4 font-display text-3xl font-extrabold text-navy sm:text-5xl">A considered process. Clearer decisions.</h2>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['01', 'Discover', 'Understand your offer, audience and business priorities.'],
            ['02', 'Plan', 'Agree objectives, budget, creative direction and measurement.'],
            ['03', 'Execute', 'Launch, monitor and manage the campaign activity.'],
            ['04', 'Review', 'Assess the data and define practical next steps.'],
          ].map(([n, title, body]) => <div key={n} className="rounded-2xl bg-[#F5F7FC] p-6"><p className="font-mono text-sm font-bold text-cobalt">{n}</p><h3 className="mt-5 text-lg font-extrabold text-navy">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{body}</p></div>)}
        </div>
      </section>

      <section className="bg-[#3158D5] px-5 py-16 text-center text-white sm:px-8 sm:py-20">
        <p className="text-xs font-extrabold uppercase tracking-[.2em] text-blue-100">Start a conversation</p>
        <h2 className="mx-auto mt-4 max-w-3xl font-display text-3xl font-extrabold sm:text-5xl">Ready to make your digital marketing more measurable?</h2>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-white/80">Tell us what you are working towards. We can discuss campaign support, digital growth and reporting needs.</p>
        <a href="tel:+2347073634507" className="mt-8 inline-flex rounded-lg bg-white px-6 py-3.5 text-sm font-extrabold text-navy hover:bg-blue-50">Contact Aderova Digital</a>
      </section>

      <footer className="bg-[#0B1429] px-5 py-10 text-white sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-display text-sm font-extrabold uppercase tracking-[.14em]">ADEROVA <span className="text-[#9DB2FF]">DIGITAL</span></p><p className="mt-2 text-xs text-white/45">{BRAND.agencyTagline}</p></div>
          <div className="flex flex-wrap gap-5 text-sm text-white/65"><a href="#services" className="hover:text-white">Services</a><a href="#pulse" className="hover:text-white">Aderova Pulse</a><Link to="/media-buyer" className="hover:text-white">Portfolio</Link><Link to="/privacy-policy" className="hover:text-white">Privacy Policy</Link><Link to="/terms-of-service" className="hover:text-white">Terms of Service</Link><a href="https://aderovapulse.vercel.app/app" className="hover:text-white">Aderova Pulse CRM ↗</a></div>
          <p className="text-xs text-white/40">© {new Date().getFullYear()} Aderova Digital</p>
        </div>
      </footer>
    </main>
  );
}
