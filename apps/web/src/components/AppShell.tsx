import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  PieChart,
  Receipt,
  Users,
} from 'lucide-react';
import clsx from 'clsx';
import { useState } from 'react';
import { activeBranch } from '../lib/api';
import { useAuth } from '../lib/auth';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/items', label: 'Items', icon: Package },
  { to: '/accounts', label: 'Chart of Accounts', icon: BookOpen },
  { to: '/reports', label: 'Reports', icon: PieChart },
];

export function AppShell() {
  const { me, signOut } = useAuth();
  const navigate = useNavigate();
  const [branch, setBranch] = useState(activeBranch.get());

  const onBranchChange = (value: string) => {
    setBranch(value);
    activeBranch.set(value);
    // Branch scoping affects every query; a reload is the simplest correct reset.
    window.location.reload();
  };

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="flex h-16 items-center gap-2 border-b border-slate-200 px-5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 font-bold text-white">
            R
          </span>
          <span className="text-lg font-semibold tracking-tight">ReQu</span>
        </div>

        <nav className="space-y-0.5 p-3">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5">
          <div className="flex items-center gap-3">
            <Building2 className="h-4 w-4 text-slate-400" />
            <span className="text-sm font-medium">{me?.organization.name}</span>
            {me && me.branches.length > 1 && (
              <select
                value={branch}
                onChange={(event) => onBranchChange(event.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
              >
                <option value="">All branches</option>
                {me.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium leading-tight">{me?.user.fullName}</p>
              <p className="text-xs text-slate-500">{me?.role}</p>
            </div>
            <button
              type="button"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              title="Sign out"
              onClick={() => {
                signOut();
                navigate('/login');
              }}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-x-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
