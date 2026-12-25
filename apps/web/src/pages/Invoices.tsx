import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '../lib/api';
import { EmptyState, Money, PageHeader, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  total: string;
  balanceDue: string;
  contact: { id: string; displayName: string };
};

const FILTERS = ['ALL', 'DRAFT', 'SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'] as const;

export function InvoicesPage() {
  const { can } = useAuth();
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('ALL');

  const query = useQuery({
    queryKey: ['invoices', status],
    queryFn: () =>
      api<{ data: Invoice[]; meta: { total: number } }>(
        `/invoices?${status === 'ALL' ? '' : `status=${status}`}`,
      ),
  });

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle={query.data ? `${query.data.meta.total} total` : undefined}
        actions={
          can('invoice:create') && (
            <button type="button" className="btn-primary">
              <Plus className="h-4 w-4" /> New invoice
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => setStatus(filter)}
            className={
              filter === status
                ? 'rounded-full bg-brand-600 px-3 py-1 text-sm font-medium text-white'
                : 'rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-600 hover:bg-slate-50'
            }
          >
            {filter.replace(/_/g, ' ').toLowerCase()}
          </button>
        ))}
      </div>

      {query.isLoading ? (
        <div className="card p-12 text-center text-sm text-slate-400">Loading invoices…</div>
      ) : query.data?.data.length === 0 ? (
        <EmptyState
          title="No invoices yet"
          description="Create your first invoice to start tracking receivables. Draft invoices do not touch the ledger until you issue them."
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Number</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Issued</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.data.map((invoice) => (
                <tr key={invoice.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{invoice.invoiceNumber}</td>
                  <td className="px-4 py-3">{invoice.contact.displayName}</td>
                  <td className="px-4 py-3 text-slate-500">{invoice.issueDate.slice(0, 10)}</td>
                  <td className="px-4 py-3 text-slate-500">{invoice.dueDate.slice(0, 10)}</td>
                  <td className="px-4 py-3"><StatusBadge status={invoice.status} /></td>
                  <td className="px-4 py-3 text-right"><Money amount={invoice.total} currency={invoice.currency} /></td>
                  <td className="px-4 py-3 text-right font-medium">
                    <Money amount={invoice.balanceDue} currency={invoice.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
