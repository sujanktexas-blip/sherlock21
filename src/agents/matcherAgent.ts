import type {
  AgentActivityEvent,
  HardFilterResult,
  ItemReport,
  MatchScoreItem,
} from '../types/index.ts';
import { type AgentApiClient, geminiApiClient } from '../services/geminiApiClient.ts';
import {
  CASE_OPEN_THRESHOLD,
  MAX_LLM_CANDIDATES,
  MAX_MATCH_DISTANCE_KM,
  filterMatchCandidates,
  selectNearestCandidates,
} from '../lib/filters.ts';

export interface MatcherOutcome {
  hardFiltered: HardFilterResult[];
  sentToLlmCount: number;
  allScores: MatchScoreItem[];
  qualifyingMatches: MatchScoreItem[];
  event: AgentActivityEvent;
  offlineFallback: boolean;
}

/**
 * Matcher Agent:
 * 1. Applies deterministic hard filters FIRST (same category, found_time >= lost_time,
 *    distance <= 5 km via Haversine, candidate status === 'open').
 * 2. Takes the 3 nearest candidates and sends ONLY those to Gemini.
 * 3. Returns qualifying matches with score >= 50 to open detective cases.
 */
export async function runMatcherAgent(
  caseId: string,
  source: ItemReport,
  pool: readonly ItemReport[],
  client: AgentApiClient = geminiApiClient,
): Promise<MatcherOutcome> {
  const hardFiltered = filterMatchCandidates(source, pool, MAX_MATCH_DISTANCE_KM);
  const nearestThree = selectNearestCandidates(hardFiltered, MAX_LLM_CANDIDATES);

  if (nearestThree.length === 0) {
    const event: AgentActivityEvent = {
      id: `evt-match-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      caseId,
      agent: 'Matcher Agent',
      action: 'Hard filters eliminated all candidates — 0 LLM calls made',
      reasoning: `Screened ${hardFiltered.length} open/opposite report(s) on category, found >= lost timing, and <= ${MAX_MATCH_DISTANCE_KM} km Haversine radius. No candidates qualified.`,
      scoreLabel: '0/100',
      timestamp: new Date().toISOString(),
      tone: 'neutral',
    };
    return {
      hardFiltered,
      sentToLlmCount: 0,
      allScores: [],
      qualifyingMatches: [],
      event,
      offlineFallback: false,
    };
  }

  const { matches, offlineFallback } = await client.scoreMatches({
    source,
    candidates: nearestThree.map((entry) => ({
      candidate: entry.candidate,
      distanceKm: entry.distanceKm,
      timeDeltaHours: entry.timeDeltaHours,
    })),
  });

  const qualifyingMatches = matches.filter((m) => m.score >= CASE_OPEN_THRESHOLD);
  const top = matches[0];

  const event: AgentActivityEvent = {
    id: `evt-match-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caseId,
    agent: 'Matcher Agent',
    action:
      qualifyingMatches.length > 0
        ? `Pinned ${qualifyingMatches.length} match thread${qualifyingMatches.length === 1 ? '' : 's'} (top score ${top.score}/100)`
        : `Evaluated ${nearestThree.length} nearest candidate(s) — none reached 50/100`,
    reasoning: top
      ? `Narrowed ${hardFiltered.length} candidate(s) to ${nearestThree.length} nearest within ${MAX_MATCH_DISTANCE_KM} km. Top candidate (${top.distanceKm.toFixed(2)} km): ${top.reasons_for[0] ?? 'scored against unique traits'}.`
      : 'Hard filters passed candidates but model returned no matching items.',
    scoreLabel: top ? `${top.score}/100` : '0/100',
    timestamp: new Date().toISOString(),
    tone: qualifyingMatches.length > 0 ? 'success' : 'warning',
    offlineFallback,
  };

  return {
    hardFiltered,
    sentToLlmCount: nearestThree.length,
    allScores: matches,
    qualifyingMatches,
    event,
    offlineFallback,
  };
}
