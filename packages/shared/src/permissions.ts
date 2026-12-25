export const ROLES = ['OWNER', 'ACCOUNTANT', 'STAFF', 'VIEWER', 'CLIENT'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Permission strings are "<resource>:<action>". The API checks them per request;
 * the web app uses the same list to hide controls the user cannot use.
 */
export const PERMISSIONS = [
  'org:manage', 'branch:manage', 'user:manage',
  'account:read', 'account:manage',
  'journal:read', 'journal:create', 'journal:post', 'journal:reverse',
  'period:close',
  'contact:read', 'contact:manage',
  'invoice:read', 'invoice:create', 'invoice:send', 'invoice:void',
  'payment:read', 'payment:create', 'payment:void',
  'bill:read', 'bill:create', 'bill:approve', 'bill:pay',
  'expense:read', 'expense:create', 'expense:approve',
  'item:read', 'item:manage', 'inventory:adjust',
  'po:read', 'po:create', 'po:receive',
  'bank:read', 'bank:reconcile',
  'report:read', 'report:export',
  'audit:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

const READ_ONLY: Permission[] = ALL.filter((p) => p.endsWith(':read'));

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL,
  // Everything financial, but not org billing or user administration.
  ACCOUNTANT: ALL.filter((p) => !['org:manage', 'user:manage', 'branch:manage'].includes(p)),
  // Day-to-day transaction entry in their assigned branches. No posting of
  // manual journals, no approvals, no period close.
  STAFF: [
    'account:read', 'journal:read',
    'contact:read', 'contact:manage',
    'invoice:read', 'invoice:create', 'invoice:send',
    'payment:read', 'payment:create',
    'bill:read', 'bill:create',
    'expense:read', 'expense:create',
    'item:read', 'po:read', 'po:create', 'po:receive',
    'bank:read', 'report:read',
  ],
  VIEWER: [...READ_ONLY, 'report:export'],
  // External client-portal users; scoped further to their own contact record.
  CLIENT: ['invoice:read', 'payment:create'],
};

export const can = (role: Role, permission: Permission): boolean =>
  ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
