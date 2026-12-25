import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '@requ/db';
import { env } from '../../config/env.js';
import { UnauthorizedError } from '../../lib/errors.js';
import type { AccessTokenPayload } from '../../middleware/auth.js';
import { ConflictError, BadRequestError } from '../../lib/errors.js';

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export async function login(params: {
  email: string;
  password: string;
  organizationId?: string;
  userAgent?: string;
  ipAddress?: string;
}) {
  const user = await prisma.user.findUnique({
    where: { email: params.email.toLowerCase() },
    include: {
      memberships: {
        where: { acceptedAt: { not: null } },
        include: { organization: { select: { id: true, name: true, slug: true } } },
      },
    },
  });

  // Constant-ish work either way so a missing account is not distinguishable
  // from a wrong password by timing.
  const passwordOk = user?.passwordHash
    ? await bcrypt.compare(params.password, user.passwordHash)
    : await bcrypt.compare(params.password, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');

  if (!user || !passwordOk || !user.isActive) throw new UnauthorizedError('Invalid credentials');
  if (user.memberships.length === 0) throw new UnauthorizedError('No organization access');

  const membership =
    user.memberships.find((m) => m.organizationId === params.organizationId) ?? user.memberships[0]!;

  const tokens = await issueTokens({
    userId: user.id,
    organizationId: membership.organizationId,
    role: membership.role,
    userAgent: params.userAgent,
    ipAddress: params.ipAddress,
  });

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  return {
    ...tokens,
    user: { id: user.id, email: user.email, fullName: user.fullName },
    organization: membership.organization,
    role: membership.role,
    organizations: user.memberships.map((m) => ({ ...m.organization, role: m.role })),
  };
}

export async function issueTokens(params: {
  userId: string;
  organizationId: string;
  role: AccessTokenPayload['role'];
  userAgent?: string;
  ipAddress?: string;
}) {
  const accessToken = jwt.sign(
    { sub: params.userId, org: params.organizationId, role: params.role } satisfies AccessTokenPayload,
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'] },
  );

  // Refresh tokens are opaque and stored hashed, so a database leak cannot be
  // replayed as a session.
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

  await prisma.refreshToken.create({
    data: {
      userId: params.userId,
      tokenHash: hashToken(refreshToken),
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null,
      expiresAt,
    },
  });

  return { accessToken, refreshToken, expiresAt };
}

export async function refresh(token: string, organizationId?: string) {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { memberships: true } } },
  });

  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw new UnauthorizedError('Refresh token is invalid or expired');
  }

  // Rotation: the presented token is burned as the new one is issued.
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const membership =
    stored.user.memberships.find((m) => m.organizationId === organizationId) ??
    stored.user.memberships[0];
  if (!membership) throw new UnauthorizedError('No organization access');

  return issueTokens({
    userId: stored.userId,
    organizationId: membership.organizationId,
    role: membership.role,
    userAgent: stored.userAgent ?? undefined,
    ipAddress: stored.ipAddress ?? undefined,
  });
}

export async function logout(token: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}


const COUNTRY_DEFAULTS = {
  IN: { currency: 'INR', timezone: 'Asia/Kolkata' },
  PH: { currency: 'PHP', timezone: 'Asia/Manila' },
  US: { currency: 'USD', timezone: 'America/New_York' },
  GB: { currency: 'GBP', timezone: 'Europe/London' },
} as const;

type RegisterParams = {
  fullName: string;
  businessName: string;
  email: string;
  password: string;
  countryCode: keyof typeof COUNTRY_DEFAULTS;
  userAgent?: string;
  ipAddress?: string;
};

export async function register(params: RegisterParams) {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim();
  const businessName = params.businessName.trim();
  const country = COUNTRY_DEFAULTS[params.countryCode];

  if (!country) {
    throw new BadRequestError('Unsupported country');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(params.password, 12);

  const slugBase =
    businessName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'business';

  const slug = `${slugBase}-${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: businessName,
        slug,
        countryCode: params.countryCode,
        baseCurrency: country.currency,
        timezone: country.timezone,
        isVatRegistered: false,
      },
    });

    const user = await tx.user.create({
      data: {
        email,
        fullName,
        passwordHash,
      },
    });

    const branch = await tx.branch.create({
      data: {
        organizationId: organization.id,
        code: 'MAIN',
        name: `${businessName} Head Office`,
        isHeadOffice: true,
      },
    });

    await tx.membership.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        role: 'OWNER',
        allBranches: true,
        acceptedAt: now,
      },
    });

    return { organization, user, branch };
  });

  const tokens = await issueTokens({
    userId: result.user.id,
    organizationId: result.organization.id,
    role: 'OWNER',
    userAgent: params.userAgent,
    ipAddress: params.ipAddress,
  });

  return {
    ...tokens,
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
    },
    organization: {
      id: result.organization.id,
      name: result.organization.name,
      slug: result.organization.slug,
    },
    role: 'OWNER' as const,
    organizations: [
      {
        id: result.organization.id,
        name: result.organization.name,
        slug: result.organization.slug,
        role: 'OWNER' as const,
      },
    ],
  };
}
