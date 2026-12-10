import { useRef, useState } from 'react';
import { Link } from 'react-router';
import Papa from 'papaparse';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import type { ImportResult, Json } from '@/types/database';
import { importMetrics } from './api';
import { useCampaignRights } from './permissions';
import { refreshCampaignData } from './refresh';

const COLUMNS = ['campaign', 'date', 'spend', 'impressions', 'reach', 'clicks', 'platform_leads', 'platform_conversions', 'platform_conversion_value'] as const;
const TEMPLATE = `${COLUMNS.join(',')}\nSummer Launch,2026-12-01,12000.50,150000,90000,2400,35,12,48000\n`;
const MAX_ROWS = 5000;
const MAX_BYTES = 2 * 1024 * 1024;

type Row = Record<string, string>;

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'aderova-pulse-metrics-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function CampaignImportPage() {
  const { canWrite } = useCampaignRights();
  const clients = useClients();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [clientId, setClientId] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: () => importMetrics(clientId, fileName, rows as unknown as Json),
    onSuccess: async (r) => {
      setResult(r);
      if (r.ok) await refreshCampaignData(queryClient);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (!canWrite) {
    return <Card><EmptyState icon="lock" title="You can't import metrics" description="Ask the agency owner for access to the Campaigns module." action={<LinkButton to="/agency/campaigns" variant="secondary">Back to campaigns</LinkButton>} /></Card>;
  }

  const reset = () => {
    setRows([]); setFileName(''); setIgnored([]); setParseError(null); setResult(null); setError(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const onFile = (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > MAX_BYTES) { setParseError('That file is larger than 2 MB. Split it into smaller imports.'); return; }
    setFileName(file.name);
    Papa.parse<Row>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'),
      complete: (res) => {
        const fields = res.meta.fields ?? [];
        const missing = ['campaign', 'date'].filter((f) => !fields.includes(f));
        if (missing.length > 0) { setParseError(`The file is missing required column(s): ${missing.join(', ')}.`); return; }
        if (res.data.length === 0) { setParseError('The file has no data rows.'); return; }
        if (res.data.length > MAX_ROWS) { setParseError(`A single import is limited to ${MAX_ROWS.toLocaleString()} rows.`); return; }
        setIgnored(fields.filter((f) => !(COLUMNS as readonly string[]).includes(f)));
        setRows(res.data.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, String(r[c] ?? '')]))));
      },
      error: () => setParseError('That file could not be read as CSV.'),
    });
  };

  return (
    <>
      <Link to="/agency/campaigns" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> Campaigns
      </Link>
      <PageHeader title="Import metrics from CSV" description="Upload daily campaign figures. Every row is checked first; nothing is saved unless the whole file is valid." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px] md:gap-6">
        <Card className="p-4 md:p-6">
          <div className="space-y-4">
            <Select label="Client" value={clientId} onChange={(e) => { setClientId(e.target.value); setResult(null); setError(null); }}>
              <option value="">Choose a client</option>
              {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <div>
              <label htmlFor="csv-file" className="mb-1.5 block text-sm font-medium text-ink">CSV file</label>
              <input id="csv-file" ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])}
                className="block w-full min-h-11 rounded-lg border border-line-strong bg-white p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-cobalt-subtle file:px-3 file:py-1.5 file:font-semibold file:text-cobalt" />
            </div>
            {parseError ? <p role="alert" className="text-sm text-danger">{parseError}</p> : null}

            {rows.length > 0 && !result?.ok ? (
              <div className="rounded-lg bg-cloud p-3 text-sm text-ink">
                <p><span className="font-semibold">{rows.length.toLocaleString()}</span> rows ready from {fileName}.</p>
                {ignored.length > 0 ? <p className="mt-1 text-xs text-muted">Ignored columns: {ignored.join(', ')}</p> : null}
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-xs">
                    <thead><tr className="text-left text-muted">{COLUMNS.map((c) => <th key={c} className="px-2 py-1 font-semibold">{c}</th>)}</tr></thead>
                    <tbody>{rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t border-line">{COLUMNS.map((c) => <td key={c} className="px-2 py-1">{r[c]}</td>)}</tr>)}</tbody>
                  </table>
                </div>
                {rows.length > 5 ? <p className="mt-1 text-xs text-muted">Showing the first 5 rows.</p> : null}
              </div>
            ) : null}

            {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}

            {result?.ok ? (
              <div role="status" className="rounded-lg bg-success-subtle p-4 text-sm text-ink">
                <p className="font-semibold text-success">Import complete</p>
                <p className="mt-1">{result.inserted} new day(s) added, {result.updated} existing day(s) updated.</p>
                <div className="mt-3 flex gap-2"><LinkButton to="/agency/campaigns" variant="secondary">View campaigns</LinkButton><Button variant="ghost" onClick={reset}>Import another file</Button></div>
              </div>
            ) : null}

            {result && !result.ok ? (
              <div role="alert" className="rounded-lg bg-danger-subtle p-4 text-sm text-ink">
                <p className="font-semibold text-danger">Nothing was imported: {result.error_count} problem(s) found</p>
                <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                  {result.errors.map((e) => <li key={`${e.row}-${e.message}`}>Row {e.row} (line {e.row + 1} of the file): {e.message}</li>)}
                </ul>
                {result.error_count > result.errors.length ? <p className="mt-2 text-xs text-muted">Showing the first {result.errors.length}. Fix these and upload again.</p> : null}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button icon="upload" disabled={!clientId || rows.length === 0 || result?.ok === true} loading={run.isPending} onClick={() => { setError(null); setResult(null); run.mutate(); }}>
                Import {rows.length > 0 ? rows.length.toLocaleString() : ''} rows
              </Button>
            </div>
          </div>
        </Card>

        <Card className="h-fit p-4 md:p-5">
          <h2 className="text-base font-semibold text-navy">File format</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted">
            <li><span className="font-medium text-ink">campaign</span> and <span className="font-medium text-ink">date</span> (YYYY-MM-DD) are required.</li>
            <li>The campaign name must match an existing campaign for the chosen client.</li>
            <li>Other columns: spend, impressions, reach, clicks, platform_leads, platform_conversions, platform_conversion_value. Blank means 0.</li>
            <li>A date that already has data is replaced.</li>
            <li>Figures are in the client's reporting currency.</li>
          </ul>
          <Button variant="secondary" icon="download" className="mt-4 w-full" onClick={downloadTemplate}>Download template</Button>
        </Card>
      </div>
    </>
  );
}
