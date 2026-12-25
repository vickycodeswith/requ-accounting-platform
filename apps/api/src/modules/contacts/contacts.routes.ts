import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@requ/db';
import { paginationSchema } from '@requ/shared';
import { requirePermission } from '../../middleware/auth.js';
import { NotFoundError } from '../../lib/errors.js';

export const contactsRouter = Router();

const contactSchema = z.object({
  displayName: z.string().min(1).max(160),
  legalName: z.string().max(160).nullish(),
  isCustomer: z.boolean().default(false),
  isVendor: z.boolean().default(false),
  email: z.string().email().nullish(),
  phone: z.string().max(40).nullish(),
  taxIdentifier: z.string().max(30).nullish(),
  isVatExempt: z.boolean().default(false),
  addressLine1: z.string().max(200).nullish(),
  city: z.string().max(80).nullish(),
  province: z.string().max(80).nullish(),
  postalCode: z.string().max(20).nullish(),
  countryCode: z.string().length(2).default('PH'),
  currency: z.string().length(3).nullish(),
  paymentTermDays: z.number().int().min(0).max(365).default(0),
  notes: z.string().max(2000).nullish(),
});

contactsRouter.get('/', requirePermission('contact:read'), async (req, res, next) => {
  try {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const { role, search } = z
      .object({ role: z.enum(['customer', 'vendor']).optional(), search: z.string().max(100).optional() })
      .parse(req.query);

    const where = {
      organizationId: req.auth!.organizationId,
      isActive: true,
      ...(role === 'customer' ? { isCustomer: true } : {}),
      ...(role === 'vendor' ? { isVendor: true } : {}),
      ...(search ? { displayName: { contains: search, mode: 'insensitive' as const } } : {}),
    };

    const [data, total] = await Promise.all([
      prisma.contact.findMany({
        where,
        orderBy: { displayName: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.contact.count({ where }),
    ]);

    res.json({ data, meta: { page, pageSize, total } });
  } catch (error) {
    next(error);
  }
});

contactsRouter.get('/:id', requirePermission('contact:read'), async (req, res, next) => {
  try {
    const contact = await prisma.contact.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!contact) throw new NotFoundError('Contact');

    // Outstanding balance is what the user actually opens this screen for.
    const [receivable, payable] = await Promise.all([
      prisma.invoice.aggregate({
        where: { contactId: contact.id, status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } },
        _sum: { balanceDue: true },
      }),
      prisma.bill.aggregate({
        where: { contactId: contact.id, status: { in: ['APPROVED', 'PARTIALLY_PAID', 'OVERDUE'] } },
        _sum: { balanceDue: true },
      }),
    ]);

    res.json({
      data: {
        ...contact,
        outstanding: {
          receivable: (receivable._sum.balanceDue ?? 0).toString(),
          payable: (payable._sum.balanceDue ?? 0).toString(),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.post('/', requirePermission('contact:manage'), async (req, res, next) => {
  try {
    const input = contactSchema.parse(req.body);
    res.status(201).json({
      data: await prisma.contact.create({
        data: { ...input, organizationId: req.auth!.organizationId },
      }),
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.patch('/:id', requirePermission('contact:manage'), async (req, res, next) => {
  try {
    const input = contactSchema.partial().parse(req.body);
    const contact = await prisma.contact.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.organizationId },
    });
    if (!contact) throw new NotFoundError('Contact');
    res.json({ data: await prisma.contact.update({ where: { id: contact.id }, data: input }) });
  } catch (error) {
    next(error);
  }
});
