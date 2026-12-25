import type { DocumentType, Prisma } from '@requ/db';
import { ConflictError } from '../../lib/errors.js';

/**
 * Draws the next document number inside the caller's transaction.
 *
 * BIR requires gapless numbering per branch, so the series row is locked with
 * SELECT ... FOR UPDATE rather than incremented optimistically. That serialises
 * concurrent invoice creation on the same series, which is the trade we want:
 * a duplicate or skipped OR number is a compliance problem, a few milliseconds
 * of contention is not.
 */
export async function drawDocumentNumber(
  tx: Prisma.TransactionClient,
  params: { organizationId: string; branchId: string | null; documentType: DocumentType },
): Promise<string> {
  const { organizationId, branchId, documentType } = params;

  // Prefer the branch's own series (BIR requires per-branch ranges for sales
  // documents) and fall back to an organization-level series for internal
  // documents like journal entries and payments, which may be recorded with no
  // branch in context. NULLS LAST puts the branch-specific row first.
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      prefix: string;
      suffix: string;
      padding: number;
      next_number: bigint;
      range_end: bigint | null;
    }>
  >`
    SELECT id, prefix, suffix, padding, next_number, range_end
    FROM document_series
    WHERE organization_id = ${organizationId}::uuid
      AND document_type = ${documentType}::"DocumentType"
      AND (branch_id = ${branchId}::uuid OR branch_id IS NULL)
      AND is_active = true
    ORDER BY branch_id NULLS LAST
    LIMIT 1
    FOR UPDATE
  `;

  const series = rows[0];
  if (!series) {
    throw new ConflictError(
      `No active number series for ${documentType}. Set one up in Settings → Document Numbering.`,
    );
  }

  if (series.range_end !== null && series.next_number > series.range_end) {
    throw new ConflictError(
      `Number series for ${documentType} is exhausted (ATP range ends at ${series.range_end}). Request a new range from the BIR.`,
    );
  }

  await tx.documentSeries.update({
    where: { id: series.id },
    data: { nextNumber: series.next_number + 1n },
  });

  const body = String(series.next_number).padStart(series.padding, '0');
  return `${series.prefix}${body}${series.suffix}`;
}
