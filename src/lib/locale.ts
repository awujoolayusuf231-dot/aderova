export interface Option {
  value: string;
  label: string;
}

let countries: Option[] | null = null;
let currencies: Option[] | null = null;
let timeZones: string[] | null = null;

const NOT_COUNTRIES = new Set(['ZZ', 'XA', 'XB', 'QO', 'EU', 'UN', 'EZ', 'AC', 'CP', 'DG', 'EA', 'IC', 'TA']);

/** ISO 3166 countries, named by the browser's own locale data (no hard-coded list to go stale). */
export function countryOptions(): Option[] {
  if (countries) return countries;
  const out: Option[] = [];
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    for (let i = 65; i <= 90; i++) {
      for (let j = 65; j <= 90; j++) {
        const code = String.fromCharCode(i, j);
        const name = names.of(code);
        if (name && name !== code && !NOT_COUNTRIES.has(code)) out.push({ value: code, label: name });
      }
    }
  } catch {
    /* very old browser: leave the list empty; country is optional */
  }
  countries = out.sort((a, b) => a.label.localeCompare(b.label));
  return countries;
}

/** Every ISO 4217 currency the browser knows, so any country's currency can be used. */
export function currencyOptions(): Option[] {
  if (currencies) return currencies;
  let codes: string[] = ['USD', 'EUR', 'GBP', 'NGN', 'GHS', 'KES', 'ZAR', 'CAD', 'AUD', 'AED', 'INR'];
  try {
    codes = Intl.supportedValuesOf('currency');
  } catch {
    /* fall back to the short list above */
  }
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(['en'], { type: 'currency' });
  } catch {
    names = null;
  }
  currencies = codes.map((code) => ({ value: code, label: `${code} — ${names?.of(code) ?? code}` }));
  return currencies;
}

export function timeZoneOptions(): string[] {
  if (timeZones) return timeZones;
  try {
    timeZones = Intl.supportedValuesOf('timeZone');
  } catch {
    timeZones = ['UTC', 'Africa/Lagos', 'Africa/Accra', 'Africa/Nairobi', 'Europe/London', 'America/New_York'];
  }
  if (!timeZones.includes('UTC')) timeZones = ['UTC', ...timeZones];
  return timeZones;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** URL-safe workspace address that satisfies the database slug rule. */
export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return base || 'client';
}
