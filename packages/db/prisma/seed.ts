import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_CHART_OF_ACCOUNTS, DEFAULT_TAX_CODES } from './chart-of-accounts';

const prisma = new PrismaClient();

const DEMO_EMAIL = process.env.SEED_USER_EMAIL ?? 'owner@requ.local';
const DEMO_PASSWORD = process.env.SEED_USER_PASSWORD ?? 'requ-dev-password';

async function main() {
  const org = await prisma.organization.upsert({
    where: { slug: 'demo-trading' },
    update: {},
    create: {
      name: 'Demo Trading Co.',
      legalName: 'Demo Trading Company, Inc.',
      slug: 'demo-trading',
      taxIdentifier: '123-456-789-0000',
      countryCode: 'PH',
      baseCurrency: 'PHP',
      isVatRegistered: true,
    },
  });

  const headOffice = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'OZC-MAIN' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'OZC-MAIN',
      name: 'Ozamiz — Head Office',
      branchTaxCode: '0000',
      city: 'Ozamiz City',
      province: 'Misamis Occidental',
      isHeadOffice: true,
    },
  });

  await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'CDO-01' } },
    update: {},
    create: {
      organizationId: org.id,
      code: 'CDO-01',
      name: 'Cagayan de Oro Branch',
      branchTaxCode: '0001',
      city: 'Cagayan de Oro',
      province: 'Misamis Oriental',
    },
  });

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      email: DEMO_EMAIL,
      fullName: 'Demo Owner',
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    update: {},
    create: {
      organizationId: org.id,
      userId: user.id,
      role: 'OWNER',
      allBranches: true,
      acceptedAt: new Date(),
    },
  });

  for (const account of DEFAULT_CHART_OF_ACCOUNTS) {
    await prisma.account.upsert({
      where: { organizationId_code: { organizationId: org.id, code: account.code } },
      update: { name: account.name, type: account.type, subtype: account.subtype },
      create: { ...account, organizationId: org.id },
    });
  }

  const systemAccounts = await prisma.account.findMany({
    where: { organizationId: org.id, systemKey: { not: null } },
    select: { id: true, systemKey: true },
  });
  const byKey = new Map(systemAccounts.map((a) => [a.systemKey!, a.id]));

  for (const tax of DEFAULT_TAX_CODES) {
    const accountId = byKey.get(tax.systemAccount) ?? null;
    await prisma.taxCode.upsert({
      where: { organizationId_code: { organizationId: org.id, code: tax.code } },
      update: {},
      create: {
        organizationId: org.id,
        code: tax.code,
        name: tax.name,
        type: tax.type,
        rate: new Prisma.Decimal(tax.rate),
        birAtcCode: tax.birAtcCode,
        collectedAccountId: tax.type === 'PURCHASE' ? null : accountId,
        paidAccountId: tax.type === 'PURCHASE' ? accountId : null,
      },
    });
  }

  // Organization-level series for internal documents. Payments and journal
  // entries can be recorded with no branch in context (consolidated view), and
  // the numbering service falls back to these when no branch series matches.
  for (const documentType of ['JOURNAL_ENTRY', 'PAYMENT'] as const) {
    const existing = await prisma.documentSeries.findFirst({
      where: { organizationId: org.id, branchId: null, documentType },
    });
    if (!existing) {
      await prisma.documentSeries.create({
        data: {
          organizationId: org.id,
          branchId: null,
          documentType,
          prefix: documentType === 'PAYMENT' ? 'PAY-' : 'JE-',
          nextNumber: 1n,
        },
      });
    }
  }

  // BIR-style number series, per branch, per document type.
  for (const branch of await prisma.branch.findMany({ where: { organizationId: org.id } })) {
    for (const documentType of ['SALES_INVOICE', 'OFFICIAL_RECEIPT', 'PURCHASE_ORDER', 'BILL', 'PAYMENT', 'JOURNAL_ENTRY'] as const) {
      await prisma.documentSeries.upsert({
        where: {
          organizationId_branchId_documentType: {
            organizationId: org.id,
            branchId: branch.id,
            documentType,
          },
        },
        update: {},
        create: {
          organizationId: org.id,
          branchId: branch.id,
          documentType,
          prefix: `${branch.code}-${documentType.split('_').map((w) => w[0]).join('')}-`,
          nextNumber: 1n,
        },
      });
    }
  }

  // Open fiscal periods for the current year.
  const year = new Date().getUTCFullYear();
  for (let month = 0; month < 12; month++) {
    const startDate = new Date(Date.UTC(year, month, 1));
    await prisma.fiscalPeriod.upsert({
      where: { organizationId_startDate: { organizationId: org.id, startDate } },
      update: {},
      create: {
        organizationId: org.id,
        name: `${year}-${String(month + 1).padStart(2, '0')}`,
        startDate,
        endDate: new Date(Date.UTC(year, month + 1, 0)),
      },
    });
  }

  console.log(`Seeded org "${org.name}" (${org.slug}), head office ${headOffice.code}`);
  console.log(`Login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
