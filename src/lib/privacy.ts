import type { CaseStatus, ItemReport, ReporterContact } from '../types/index.ts';
import { roundCoordinate } from './haversine.ts';

/**
 * Contact details (especially finder contact) are strictly hidden until VERIFIED, HANDOVER, or CLOSED.
 */
export function canRevealContactInfo(status: CaseStatus): boolean {
  return status === 'VERIFIED' || status === 'HANDOVER' || status === 'CLOSED';
}

export interface RedactedReportView {
  id: string;
  kind: ItemReport['kind'];
  title: string;
  description: string;
  occurredAt: string;
  location: {
    name: string;
    lat: number; // Strictly rounded to 2 decimals
    lng: number; // Strictly rounded to 2 decimals
  };
  photoUrl: string;
  photoAlt: string;
  contact: ReporterContact | null;
  category: string;
  brand: string | null;
  color: string | null;
  public_details: string[];
  hiddenDetailsCount: number;
}

/**
 * Produces a privacy-safe view of a report:
 * - Rounds coordinates strictly to 2 decimal places
 * - Never exposes `hidden_details` or expected answers
 * - Withholds `contact` whenever `status` is not VERIFIED / HANDOVER / CLOSED
 */
export function toPublicReportView(
  report: ItemReport,
  caseStatus: CaseStatus | null,
): RedactedReportView {
  const revealContact = caseStatus !== null && canRevealContactInfo(caseStatus);
  return {
    id: report.id,
    kind: report.kind,
    title: report.title,
    description: report.description,
    occurredAt: report.occurredAt,
    location: {
      name: report.location.name,
      lat: roundCoordinate(report.location.lat),
      lng: roundCoordinate(report.location.lng),
    },
    photoUrl: report.photoUrl,
    photoAlt: report.photoAlt,
    contact: revealContact ? { ...report.contact } : null,
    category: report.intake?.category ?? 'other',
    brand: report.intake?.brand ?? null,
    color: report.intake?.color ?? null,
    public_details: report.intake?.public_details ?? [],
    hiddenDetailsCount: report.intake?.hidden_details.length ?? 0,
  };
}
