import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Money, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';

type ProfitAndLoss = {
  sections: Array<{ key: string; label: string; total: string; lines: Array<{ code: string; name: string; amount: string }> }>;
  summary: { grossProfit: string; operatingIncome: string; netIncome: string };
};

type TrialBalance = {
  rows: Array<{ accountId: string; code: string; name: string; debit: string; credit: string }>;
  totals: { debit: string; credit: string };
  isBalanced: boolean;
};

const REPORTS = [
  { key: 'profit-and-loss', label: 'Profit & Loss' },
  { key: 'trial-balance', label: 'Trial Balance' },
] as const;

export function ReportsPage() {
  const { me } = useAuth();
  const currency = me?.organization.baseCurrency ?? 'PHP';
  const [report, setReport] = useState<(typeof REPORTS)[number]['key']>('profit-and-loss');
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const query = useQuery({
    queryKey: [report, from, to],
    queryFn: () => api<{ data: ProfitAndLoss | TrialBalance }>(`/reports/${report}?from=${from}&to=${to}`),
  });

  return (
    <>
      <PageHeader title="Reports" subtitle="Generated live from the general ledger." />

      <div className="card mb-6 flex flex-wrap items-end gap-4 p-4">
        <div>
          <label className="label" htmlFor="report">Report</label>
          <select
            id="report"
            className="input"
            value={report}
            onChange={(e) => setReport(e.target.value as typeof report)}
          >
            {REPORTS.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">From</label>
          <input id="from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="to">To</label>
          <input id="to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {query.isLoading && <div className="card p-12 text-center text-sm text-slate-400">Building report…</div>}

      {report === 'profit-and-loss' && query.data && (
        <ProfitAndLossView data={query.data.data as ProfitAndLoss} currency={currency} />
      )}
      {report === 'trial-balance' && query.data && (
        <TrialBalanceView data={query.data.data as TrialBalance} currency={currency} />
      )}
    </>
  );
}

function ProfitAndLossView({ data, currency }: { data: ProfitAndLoss; currency: string }) {
  return (
    <div className="card divide-y divide-slate-100">
      {data.sections.map((section) => (
        <section key={section.key} className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{section.label}</h2>
            <Money amount={section.total} currency={currency} />
          </div>
          <table className="w-full text-sm">
            <tbody>
              {section.lines.map((line) => (
                <tr key={line.code} className="text-slate-600">
                  <td className="w-20 py-1 font-mono text-xs text-slate-400">{line.code}</td>
                  <td className="py-1">{line.name}</td>
                  <td className="py-1 text-right"><Money amount={line.amount} currency={currency} /></td>
                </tr>
              ))}
              {section.lines.length === 0 && (
                <tr><td className="py-1 text-sm text-slate-400">No activity</td></tr>
              )}
            </tbody>
          </table>
        </section>
      ))}

      <div className="flex items-center justify-between bg-slate-50 p-5 text-lg font-semibold">
        <span>Net income</span>
        <Money amount={data.summary.netIncome} currency={currency} />
      </div>
    </div>
  );
}

function TrialBalanceView({ data, currency }: { data: TrialBalance; currency: string }) {
  return (
    <div className="card overflow-hidden">
      {!data.isBalanced && (
        <p className="bg-rose-50 px-4 py-2 text-sm text-rose-700">
          Trial balance does not balance — this indicates a data integrity problem. Contact support.
        </p>
      )}
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">Code</th>
            <th className="px-4 py-3">Account</th>
            <th className="px-4 py-3 text-right">Debit</th>
            <th className="px-4 py-3 text-right">Credit</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.accountId} className="border-t border-slate-100">
              <td className="px-4 py-2 font-mono text-xs text-slate-500">{row.code}</td>
              <td className="px-4 py-2">{row.name}</td>
              <td className="px-4 py-2 text-right"><Money amount={row.debit} currency={currency} /></td>
              <td className="px-4 py-2 text-right"><Money amount={row.credit} currency={currency} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold">
          <tr>
            <td className="px-4 py-3" colSpan={2}>Totals</td>
            <td className="px-4 py-3 text-right"><Money amount={data.totals.debit} currency={currency} /></td>
            <td className="px-4 py-3 text-right"><Money amount={data.totals.credit} currency={currency} /></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
