import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Money, PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';

type Account = {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  subtype: string;
  systemKey: string | null;
  cachedBalance: string;
};

const TYPE_ORDER: Account['type'][] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
const TYPE_LABEL: Record<Account['type'], string> = {
  ASSET: 'Assets',
  LIABILITY: 'Liabilities',
  EQUITY: 'Equity',
  REVENUE: 'Revenue',
  EXPENSE: 'Expenses',
};

export function ChartOfAccountsPage() {
  const { me } = useAuth();
  const currency = me?.organization.baseCurrency ?? 'PHP';
  const query = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api<{ data: Account[] }>('/accounts'),
  });

  const accounts = query.data?.data ?? [];

  return (
    <>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Every transaction in ReQu posts to two or more of these accounts."
      />

      <div className="space-y-6">
        {TYPE_ORDER.map((type) => {
          const rows = accounts.filter((account) => account.type === type);
          if (rows.length === 0) return null;

          return (
            <section key={type} className="card overflow-hidden">
              <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold">
                {TYPE_LABEL[type]}
              </h2>
              <table className="w-full text-sm">
                <tbody>
                  {rows.map((account) => (
                    <tr key={account.id} className="border-b border-slate-100 last:border-0">
                      <td className="w-24 px-4 py-2.5 font-mono text-xs text-slate-500">{account.code}</td>
                      <td className="px-4 py-2.5">
                        {account.name}
                        {account.systemKey && (
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                            system
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Money amount={account.cachedBalance} currency={currency} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>
    </>
  );
}
