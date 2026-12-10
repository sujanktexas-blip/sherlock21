import type { HardFilterResult, ItemReport } from '../types/index.ts';
import { calculateHaversineDistanceKm } from './haversine.ts';

/** Maximum distance between lost and found items (<= 5 km inclusive). */
export const MAX_MATCH_DISTANCE_KM = 5;

/** Maximum nearest candidates sent to Gemini in one matching request. */
export const MAX_LLM_CANDIDATES = 3;

/** Minimum Gemini match score (0-100) to open a detective case. */
export const CASE_OPEN_THRESHOLD = 50;

/** Score threshold for a strong green match ring. */
export const STRONG_MATCH_THRESHOLD = 85;

/**
 * Hard pre-filter executed strictly before any Gemini API call:
 * 1. Opposite report kinds (lost vs. found) and distinct IDs
 * 2. Candidate item is still open (`status === 'open'`)
 * 3. Exact same Intake category
 * 4. found_time >= lost_time
 * 5. Haversine distance <= 5 km
 */
export function filterMatchCandidates(
  source: ItemReport,
  pool: readonly ItemReport[],
  maxDistanceKm: number = MAX_MATCH_DISTANCE_KM,
): HardFilterResult[] {
  const sourceTimeMs = Date.parse(source.occurredAt);
  const sourceCategory = source.intake?.category ?? null;

  return pool
    .filter((candidate) => candidate.id !== source.id && candidate.kind !== source.kind)
    .map((candidate): HardFilterResult => {
      const candidateTimeMs = Date.parse(candidate.occurredAt);
      const distanceKm = calculateHaversineDistanceKm(
        source.location.lat,
        source.location.lng,
        candidate.location.lat,
        candidate.location.lng,
      );

      const lostTimeMs = source.kind === 'lost' ? sourceTimeMs : candidateTimeMs;
      const foundTimeMs = source.kind === 'found' ? sourceTimeMs : candidateTimeMs;
      const timeDeltaHours = Math.round(((foundTimeMs - lostTimeMs) / (1000 * 60 * 60)) * 100) / 100;

      if (candidate.status !== 'open') {
        return {
          candidate,
          distanceKm,
          timeDeltaHours,
          passed: false,
          rejectionReason: `Candidate is no longer open (status: ${candidate.status})`,
        };
      }

      const candidateCategory = candidate.intake?.category ?? null;
      if (!sourceCategory || !candidateCategory || sourceCategory !== candidateCategory) {
        return {
          candidate,
          distanceKm,
          timeDeltaHours,
          passed: false,
          rejectionReason: `Category mismatch (${sourceCategory ?? 'unknown'} vs ${candidateCategory ?? 'unknown'})`,
        };
      }

      if (Number.isNaN(lostTimeMs) || Number.isNaN(foundTimeMs) || foundTimeMs < lostTimeMs) {
        return {
          candidate,
          distanceKm,
          timeDeltaHours,
          passed: false,
          rejectionReason: 'Found timestamp precedes lost timestamp',
        };
      }

      if (distanceKm > maxDistanceKm) {
        return {
          candidate,
          distanceKm,
          timeDeltaHours,
          passed: false,
          rejectionReason: `Distance ${distanceKm.toFixed(2)} km exceeds ${maxDistanceKm} km limit`,
        };
      }

      return {
        candidate,
        distanceKm,
        timeDeltaHours,
        passed: true,
      };
    });
}

/**
 * Takes strictly the 3 nearest passing candidates sorted by Haversine distance ascending.
 */
export function selectNearestCandidates(
  results: readonly HardFilterResult[],
  limit: number = MAX_LLM_CANDIDATES,
): HardFilterResult[] {
  return results
    .filter((r) => r.passed)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.timeDeltaHours - b.timeDeltaHours)
    .slice(0, Math.max(0, limit));
}

/**
 * Classifies a 0-100 match score into display tier.
 */
export function getMatchTier(score: number): 'strong' | 'possible' | 'reject' {
  if (!Number.isFinite(score) || score < CASE_OPEN_THRESHOLD) {
    return 'reject';
  }
  return score >= STRONG_MATCH_THRESHOLD ? 'strong' : 'possible';
}
