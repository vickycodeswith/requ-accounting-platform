import type { AccountSubtype, AccountType } from '@prisma/client';

export type SeedAccount = {
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
  /** Referenced by the posting rules; these accounts cannot be deleted. */
  systemKey?: string;
};

/**
 * Default chart of accounts for a Philippine SMB. Numbering follows the
 * conventional 1000/2000/3000/4000/5000 blocks so bookkeepers recognise it.
 */
export const DEFAULT_CHART_OF_ACCOUNTS: SeedAccount[] = [
  // Assets
  { code: '1010', name: 'Cash on Hand', type: 'ASSET', subtype: 'CASH_AND_BANK', systemKey: 'cash_on_hand' },
  { code: '1020', name: 'Cash in Bank', type: 'ASSET', subtype: 'CASH_AND_BANK' },
  { code: '1030', name: 'Petty Cash Fund', type: 'ASSET', subtype: 'CASH_AND_BANK' },
  { code: '1100', name: 'Accounts Receivable', type: 'ASSET', subtype: 'ACCOUNTS_RECEIVABLE', systemKey: 'accounts_receivable' },
  { code: '1110', name: 'Allowance for Doubtful Accounts', type: 'ASSET', subtype: 'OTHER_CURRENT_ASSET' },
  { code: '1200', name: 'Inventory', type: 'ASSET', subtype: 'INVENTORY', systemKey: 'inventory' },
  { code: '1210', name: 'Goods in Transit', type: 'ASSET', subtype: 'INVENTORY' },
  { code: '1300', name: 'Input VAT', type: 'ASSET', subtype: 'OTHER_CURRENT_ASSET', systemKey: 'input_vat' },
  { code: '1310', name: 'Creditable Withholding Tax', type: 'ASSET', subtype: 'OTHER_CURRENT_ASSET', systemKey: 'creditable_wht' },
  { code: '1320', name: 'Prepaid Expenses', type: 'ASSET', subtype: 'PREPAID_EXPENSE' },
  { code: '1400', name: 'Advances to Suppliers', type: 'ASSET', subtype: 'OTHER_CURRENT_ASSET' },
  { code: '1500', name: 'Property, Plant and Equipment', type: 'ASSET', subtype: 'FIXED_ASSET' },
  { code: '1510', name: 'Furniture and Fixtures', type: 'ASSET', subtype: 'FIXED_ASSET' },
  { code: '1520', name: 'Transportation Equipment', type: 'ASSET', subtype: 'FIXED_ASSET' },
  { code: '1590', name: 'Accumulated Depreciation', type: 'ASSET', subtype: 'ACCUMULATED_DEPRECIATION' },

  // Liabilities
  { code: '2010', name: 'Accounts Payable', type: 'LIABILITY', subtype: 'ACCOUNTS_PAYABLE', systemKey: 'accounts_payable' },
  { code: '2020', name: 'Credit Card Payable', type: 'LIABILITY', subtype: 'CREDIT_CARD' },
  { code: '2100', name: 'Output VAT', type: 'LIABILITY', subtype: 'TAX_PAYABLE', systemKey: 'output_vat' },
  { code: '2110', name: 'Withholding Tax Payable', type: 'LIABILITY', subtype: 'TAX_PAYABLE', systemKey: 'withholding_tax_payable' },
  { code: '2120', name: 'Income Tax Payable', type: 'LIABILITY', subtype: 'TAX_PAYABLE' },
  { code: '2200', name: 'SSS / PhilHealth / Pag-IBIG Payable', type: 'LIABILITY', subtype: 'OTHER_CURRENT_LIABILITY' },
  { code: '2210', name: 'Salaries Payable', type: 'LIABILITY', subtype: 'OTHER_CURRENT_LIABILITY' },
  { code: '2300', name: 'Customer Deposits', type: 'LIABILITY', subtype: 'OTHER_CURRENT_LIABILITY', systemKey: 'customer_deposits' },
  { code: '2400', name: 'Loans Payable', type: 'LIABILITY', subtype: 'LONG_TERM_LIABILITY' },

  // Equity
  { code: '3010', name: "Owner's Capital", type: 'EQUITY', subtype: 'OWNER_EQUITY' },
  { code: '3020', name: "Owner's Drawings", type: 'EQUITY', subtype: 'OWNER_EQUITY' },
  { code: '3900', name: 'Retained Earnings', type: 'EQUITY', subtype: 'RETAINED_EARNINGS', systemKey: 'retained_earnings' },
  { code: '3990', name: 'Opening Balance Equity', type: 'EQUITY', subtype: 'OWNER_EQUITY', systemKey: 'opening_balance_equity' },

  // Revenue
  { code: '4010', name: 'Sales Revenue', type: 'REVENUE', subtype: 'OPERATING_REVENUE', systemKey: 'sales_revenue' },
  { code: '4020', name: 'Service Revenue', type: 'REVENUE', subtype: 'OPERATING_REVENUE' },
  { code: '4030', name: 'Sales Returns and Allowances', type: 'REVENUE', subtype: 'OPERATING_REVENUE' },
  { code: '4040', name: 'Sales Discounts', type: 'REVENUE', subtype: 'OPERATING_REVENUE', systemKey: 'sales_discounts' },
  { code: '4900', name: 'Other Income', type: 'REVENUE', subtype: 'OTHER_INCOME' },
  { code: '4910', name: 'Foreign Exchange Gain', type: 'REVENUE', subtype: 'OTHER_INCOME', systemKey: 'fx_gain' },

  // Cost of sales
  { code: '5010', name: 'Cost of Goods Sold', type: 'EXPENSE', subtype: 'COST_OF_GOODS_SOLD', systemKey: 'cogs' },
  { code: '5020', name: 'Freight In', type: 'EXPENSE', subtype: 'COST_OF_GOODS_SOLD' },
  { code: '5030', name: 'Inventory Shrinkage', type: 'EXPENSE', subtype: 'COST_OF_GOODS_SOLD', systemKey: 'inventory_adjustment' },

  // Operating expenses
  { code: '6010', name: 'Salaries and Wages', type: 'EXPENSE', subtype: 'PAYROLL_EXPENSE' },
  { code: '6020', name: 'Employee Benefits', type: 'EXPENSE', subtype: 'PAYROLL_EXPENSE' },
  { code: '6030', name: 'Rent Expense', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6040', name: 'Utilities', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6050', name: 'Communication and Internet', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6060', name: 'Transportation and Delivery', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6070', name: 'Repairs and Maintenance', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6080', name: 'Supplies', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6090', name: 'Professional Fees', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6100', name: 'Taxes and Licenses', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6110', name: 'Advertising and Promotions', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6120', name: 'Bank Charges', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6130', name: 'Depreciation Expense', type: 'EXPENSE', subtype: 'DEPRECIATION_EXPENSE' },
  { code: '6140', name: 'Insurance', type: 'EXPENSE', subtype: 'OPERATING_EXPENSE' },
  { code: '6900', name: 'Miscellaneous Expense', type: 'EXPENSE', subtype: 'OTHER_EXPENSE' },
  { code: '6910', name: 'Foreign Exchange Loss', type: 'EXPENSE', subtype: 'OTHER_EXPENSE', systemKey: 'fx_loss' },
];

export const DEFAULT_TAX_CODES = [
  { code: 'VAT12', name: 'VAT 12%', type: 'SALES' as const, rate: 12, birAtcCode: 'VAT', systemAccount: 'output_vat' },
  { code: 'VAT12-IN', name: 'Input VAT 12%', type: 'PURCHASE' as const, rate: 12, birAtcCode: 'VAT', systemAccount: 'input_vat' },
  { code: 'VAT0', name: 'Zero-rated', type: 'SALES' as const, rate: 0, birAtcCode: 'VZ', systemAccount: 'output_vat' },
  { code: 'VAT-EX', name: 'VAT-exempt', type: 'SALES' as const, rate: 0, birAtcCode: 'VE', systemAccount: 'output_vat' },
  { code: 'EWT1', name: 'Expanded Withholding Tax 1% (goods)', type: 'WITHHOLDING' as const, rate: 1, birAtcCode: 'WC158', systemAccount: 'withholding_tax_payable' },
  { code: 'EWT2', name: 'Expanded Withholding Tax 2% (services)', type: 'WITHHOLDING' as const, rate: 2, birAtcCode: 'WC160', systemAccount: 'withholding_tax_payable' },
  { code: 'EWT5', name: 'Expanded Withholding Tax 5% (rentals)', type: 'WITHHOLDING' as const, rate: 5, birAtcCode: 'WC100', systemAccount: 'withholding_tax_payable' },
  { code: 'EWT10', name: 'Expanded Withholding Tax 10% (professional)', type: 'WITHHOLDING' as const, rate: 10, birAtcCode: 'WC010', systemAccount: 'withholding_tax_payable' },
];
