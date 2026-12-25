import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { accountsRouter } from '../modules/accounts/accounts.routes.js';
import { journalRouter } from '../modules/journal/journal.routes.js';
import { contactsRouter } from '../modules/contacts/contacts.routes.js';
import { invoicesRouter } from '../modules/invoices/invoices.routes.js';
import { paymentsRouter } from '../modules/payments/payments.routes.js';
import { itemsRouter } from '../modules/items/items.routes.js';
import { reportsRouter } from '../modules/reports/reports.routes.js';
import { plannedRouter } from './planned.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => res.json({ status: 'ok', version: '0.1.0' }));

// Public
apiRouter.use('/auth', authRouter);

// Everything below is authenticated and audited.
apiRouter.use(authenticate, auditLog);

apiRouter.use('/accounts', accountsRouter);
apiRouter.use('/journal-entries', journalRouter);
apiRouter.use('/contacts', contactsRouter);
apiRouter.use('/invoices', invoicesRouter);
apiRouter.use('/payments', paymentsRouter);
apiRouter.use('/items', itemsRouter);
apiRouter.use('/reports', reportsRouter);

// --- Reserved, not yet implemented -----------------------------------------
apiRouter.use(
  '/bills',
  plannedRouter('vendor bills', 'v1.1', [
    'GET /bills',
    'POST /bills',
    'POST /bills/:id/submit',
    'POST /bills/:id/approve',
    'POST /bills/:id/void',
  ]),
);
apiRouter.use(
  '/expenses',
  plannedRouter('expenses', 'v1.1', [
    'GET /expenses',
    'POST /expenses',
    'POST /expenses/receipt-scan',
    'POST /expenses/:id/approve',
  ]),
);
apiRouter.use(
  '/purchase-orders',
  plannedRouter('purchase orders', 'v1.2', [
    'GET /purchase-orders',
    'POST /purchase-orders',
    'POST /purchase-orders/:id/send',
    'POST /purchase-orders/:id/receive',
  ]),
);
apiRouter.use(
  '/inventory',
  plannedRouter('inventory', 'v1.2', [
    'GET /inventory/levels',
    'POST /inventory/adjustments',
    'POST /inventory/transfers',
    'GET /inventory/valuation',
  ]),
);
apiRouter.use(
  '/bank-accounts',
  plannedRouter('banking and reconciliation', 'v1.1', [
    'GET /bank-accounts',
    'POST /bank-accounts/:id/import',
    'GET /bank-accounts/:id/transactions',
    'POST /bank-accounts/:id/reconcile',
  ]),
);
apiRouter.use(
  '/tax',
  plannedRouter('BIR tax reporting', 'v1.1', [
    'GET /tax/codes',
    'GET /tax/vat-summary',
    'GET /tax/withholding-summary',
    'GET /tax/exports/2550m',
  ]),
);
apiRouter.use(
  '/payroll',
  plannedRouter('payroll-lite', 'v2', [
    'GET /payroll/employees',
    'POST /payroll/runs',
    'GET /payroll/runs/:id/payslips',
  ]),
);
