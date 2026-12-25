import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '@requ/shared';
import { api } from '../lib/api';
import { PageHeader, StatCard } from '../components/ui';
import { useAuth } from '../lib/auth';

type ProfitAndLoss = {
  sections: Array<{ key: string; label: string; total: string; lines: Array<{ code: string; name: string; amount: string }> }>;
  summary: { grossProfit: string; operatingIncome: string; netIncome: string };
};

type Aging = { rows: Array<{ contactId: string; name: string; total: string; buckets: Record<string, string> }> };

const startOfYear = () => `${new Date().getFullYear()}-01-01`;
const today = () => new Date().toISOString().slice(0, 10);

export function DashboardPage() {
  const { me } = useAuth();
  const currency = me?.organization.baseCurrency ?? 'PHP';

  const pl = useQuery({
    queryKey: ['pl', startOfYear(), today()],
    queryFn: () =>
      api<{ data: ProfitAndLoss }>(`/reports/profit-and-loss?from=${startOfYear()}&to=${today()}`),
  });

  const aging = useQuery({
    queryKey: ['aging'],
    queryFn: () => api<{ data: Aging }>(`/reports/aging/receivables?asOf=${today()}`),
  });

  const summary = pl.data?.data.summary;
  const revenue = pl.data?.data.sections.find((s) => s.key === 'revenue');
  const expenses = pl.data?.data.sections.find((s) => s.key === 'operatingExpenses');
  const outstanding = aging.data?.data.rows.reduce((sum, row) => sum + Number(row.total), 0) ?? 0;

  const expenseChart =
    expenses?.lines
      .map((line) => ({ name: line.name, amount: Math.abs(Number(line.amount)) }))
      .filter((row) => row.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8) ?? [];

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Year to date · ${me?.organization.name ?? ''}`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={formatMoney(revenue?.total ?? 0, currency)} tone="positive" />
        <StatCard label="Operating expenses" value={formatMoney(expenses?.total ?? 0, currency)} />
        <StatCard
          label="Net income"
          value={formatMoney(summary?.netIncome ?? 0, currency)}
          tone={Number(summary?.netIncome ?? 0) >= 0 ? 'positive' : 'negative'}
        />
        <StatCard
          label="Outstanding receivables"
          value={formatMoney(outstanding, currency)}
          hint={`${aging.data?.data.rows.length ?? 0} customers with open balances`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Where the money goes</h2>
          {expenseChart.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No expenses posted yet</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={expenseChart} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value: number) => formatMoney(value, currency)} />
                <Bar dataKey="amount" fill="#12856b" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Who owes you</h2>
          {aging.isLoading ? (
            <p className="py-12 text-center text-sm text-slate-400">Loading…</p>
          ) : aging.data?.data.rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">Nothing outstanding — nice.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="pb-2">Customer</th>
                  <th className="pb-2 text-right">Current</th>
                  <th className="pb-2 text-right">Overdue</th>
                  <th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {aging.data?.data.rows.slice(0, 8).map((row) => {
                  const overdue =
                    Number(row.buckets.d1_30) +
                    Number(row.buckets.d31_60) +
                    Number(row.buckets.d61_90) +
                    Number(row.buckets.over90);
                  return (
                    <tr key={row.contactId} className="border-b border-slate-100 last:border-0">
                      <td className="py-2">{row.name}</td>
                      <td className="tabular py-2 text-right">{formatMoney(row.buckets.current ?? 0, currency)}</td>
                      <td className="tabular py-2 text-right text-rose-600">{formatMoney(overdue, currency)}</td>
                      <td className="tabular py-2 text-right font-medium">{formatMoney(row.total, currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
