
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useAuth } from './lib/auth';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { DashboardPage } from './pages/Dashboard';
import { InvoicesPage } from './pages/Invoices';
import { ChartOfAccountsPage } from './pages/ChartOfAccounts';
import { ReportsPage } from './pages/Reports';
import { PlaceholderPage } from './pages/Placeholder';

export function App() {
  const { me, loading } = useAuth();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-400">
        Loading…
      </div>
    );
  }

  if (!me) {
  return (
    <Routes>
      <Route path="/" element={<RegisterPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Navigate to="/register" replace />} />
    </Routes>
  );
}

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/register" element={<Navigate to="/" replace />} />

      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="accounts" element={<ChartOfAccountsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route
          path="expenses"
          element={<PlaceholderPage title="Expenses" phase="v1.1" />}
        />
        <Route
          path="contacts"
          element={<PlaceholderPage title="Contacts" phase="v1" />}
        />
        <Route
          path="items"
          element={<PlaceholderPage title="Items & Inventory" phase="v1.2" />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
