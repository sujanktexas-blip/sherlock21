import { describe, expect, it, vi } from 'vitest';
import type { ItemReport } from '../types/index.ts';
import type { AgentApiClient } from '../services/geminiApiClient.ts';
import {
  CASE_OPEN_THRESHOLD,
  MAX_LLM_CANDIDATES,
  MAX_MATCH_DISTANCE_KM,
  filterMatchCandidates,
  getMatchTier,
  selectNearestCandidates,
} from '../lib/filters.ts';
import { runMatcherAgent } from '../agents/matcherAgent.ts';

function makeReport(overrides: Partial<ItemReport> = {}): ItemReport {
  return {
    id: overrides.id ?? 'rep-1',
    kind: overrides.kind ?? 'found',
    status: overrides.status ?? 'open',
    title: overrides.title ?? 'Brown leather wallet',
    description: overrides.description ?? 'Found a brown leather wallet near the transit gate.',
    occurredAt: overrides.occurredAt ?? '2026-05-01T14:00:00.000Z',
    location: overrides.location ?? {
      name: 'Market St Station',
      lat: 37.7894,
      lng: -122.4014,
    },
    photoUrl: '/src/assets/images/evidence_leather_wallet_1796880980792.jpg',
    photoAlt: 'Leather wallet',
    contact: {
      name: 'Finder Person',
      email: 'finder@example.com',
      phone: '+1 415-555-0100',
    },
    intake: {
      category: 'wallet',
      brand: 'Bellroy',
      color: 'brown',
      public_details: ['bifold leather'],
      hidden_details: ['brass rivet inside coin pocket'],
    },
    createdAt: '2026-05-01T14:05:00.000Z',
    ...overrides,
  };
}

describe('hard filters and Matcher Agent efficiency', () => {
  const lostWallet = makeReport({
    id: 'lost-1',
    kind: 'lost',
    occurredAt: '2026-05-01T12:00:00.000Z',
    location: { name: 'Union Square', lat: 37.788, lng: -122.4075 },
  });

  it('rejects closed items, mismatched categories, found_time < lost_time, and distance > 5 km', () => {
    const validFound = makeReport({
      id: 'found-ok',
      occurredAt: '2026-05-01T13:30:00.000Z',
      location: { name: 'Powell St', lat: 37.7844, lng: -122.4079 }, // ~0.4 km
    });
    const closedFound = makeReport({
      id: 'found-closed',
      status: 'closed',
      occurredAt: '2026-05-01T13:30:00.000Z',
    });
    const wrongCategory = makeReport({
      id: 'found-phone',
      occurredAt: '2026-05-01T13:30:00.000Z',
      intake: {
        category: 'phone',
        brand: null,
        color: 'black',
        public_details: [],
        hidden_details: [],
      },
    });
    const foundBeforeLost = makeReport({
      id: 'found-early',
      occurredAt: '2026-05-01T11:30:00.000Z', // 30m BEFORE lost
    });
    const tooFar = makeReport({
      id: 'found-far',
      occurredAt: '2026-05-01T13:30:00.000Z',
      location: { name: 'Oakland', lat: 37.8044, lng: -122.2712 }, // ~12 km away
    });

    const results = filterMatchCandidates(
      lostWallet,
      [validFound, closedFound, wrongCategory, foundBeforeLost, tooFar],
      MAX_MATCH_DISTANCE_KM,
    );

    const byId = Object.fromEntries(results.map((r) => [r.candidate.id, r]));
    expect(byId['found-ok'].passed).toBe(true);
    expect(byId['found-closed'].passed).toBe(false);
    expect(byId['found-phone'].passed).toBe(false);
    expect(byId['found-early'].passed).toBe(false);
    expect(byId['found-far'].passed).toBe(false);
  });

  it('selects strictly the 3 nearest passing candidates sorted by Haversine distance', () => {
    const candidates = [
      makeReport({ id: 'f-4km', location: { name: '4km', lat: 37.824, lng: -122.4075 } }),
      makeReport({ id: 'f-0.2km', location: { name: '0.2km', lat: 37.7898, lng: -122.4075 } }),
      makeReport({ id: 'f-2km', location: { name: '2km', lat: 37.806, lng: -122.4075 } }),
      makeReport({ id: 'f-1km', location: { name: '1km', lat: 37.797, lng: -122.4075 } }),
      makeReport({ id: 'f-3km', location: { name: '3km', lat: 37.815, lng: -122.4075 } }),
    ];

    const filtered = filterMatchCandidates(lostWallet, candidates);
    const topThree = selectNearestCandidates(filtered, MAX_LLM_CANDIDATES);

    expect(topThree).toHaveLength(3);
    expect(topThree.map((r) => r.candidate.id)).toEqual(['f-0.2km', 'f-1km', 'f-2km']);
  });

  it('classifies score tiers accurately around 50 and 85 thresholds', () => {
    expect(getMatchTier(92)).toBe('strong');
    expect(getMatchTier(85)).toBe('strong');
    expect(getMatchTier(84)).toBe('possible');
    expect(getMatchTier(CASE_OPEN_THRESHOLD)).toBe('possible');
    expect(getMatchTier(49)).toBe('reject');
    expect(getMatchTier(Number.NaN)).toBe('reject');
  });

  it('makes 0 Gemini calls when hard filters eliminate all candidates', async () => {
    const mockClient: AgentApiClient = {
      analyzeIntake: vi.fn(),
      scoreMatches: vi.fn(),
      generateQuestions: vi.fn(),
      gradeAnswers: vi.fn(),
      planRecovery: vi.fn(),
      transcribeVoiceReport: vi.fn(),
      resetServerLimits: vi.fn(),
      clearCaches: vi.fn(),
    };

    const farFound = makeReport({
      id: 'found-far-only',
      location: { name: 'San Jose', lat: 37.3382, lng: -121.8863 },
    });

    const outcome = await runMatcherAgent('case-0', lostWallet, [farFound], mockClient);
    expect(outcome.sentToLlmCount).toBe(0);
    expect(outcome.qualifyingMatches).toHaveLength(0);
    expect(mockClient.scoreMatches).not.toHaveBeenCalled();
  });

  it('sends at most 3 nearest candidates to Gemini and opens cases only for scores >= 50', async () => {
    const scoreMatches = vi.fn().mockResolvedValue({
      offlineFallback: false,
      matches: [
        {
          id: 'f-1',
          score: 88,
          reasons_for: ['Unique brass snap mark matches'],
          reasons_against: [],
          distanceKm: 0.2,
        },
        {
          id: 'f-2',
          score: 54,
          reasons_for: ['Same category and brown leather'],
          reasons_against: ['Different stitching noted'],
          distanceKm: 1.0,
        },
        {
          id: 'f-3',
          score: 34,
          reasons_for: ['Same category'],
          reasons_against: ['Brand mismatch'],
          distanceKm: 2.0,
        },
      ],
    });

    const mockClient: AgentApiClient = {
      analyzeIntake: vi.fn(),
      scoreMatches,
      generateQuestions: vi.fn(),
      gradeAnswers: vi.fn(),
      planRecovery: vi.fn(),
      transcribeVoiceReport: vi.fn(),
      resetServerLimits: vi.fn(),
      clearCaches: vi.fn(),
    };

    const pool = [
      makeReport({ id: 'f-1', location: { name: 'Near 1', lat: 37.7898, lng: -122.4075 } }),
      makeReport({ id: 'f-2', location: { name: 'Near 2', lat: 37.797, lng: -122.4075 } }),
      makeReport({ id: 'f-3', location: { name: 'Near 3', lat: 37.806, lng: -122.4075 } }),
      makeReport({ id: 'f-4', location: { name: 'Near 4', lat: 37.815, lng: -122.4075 } }),
    ];

    const outcome = await runMatcherAgent('case-1', lostWallet, pool, mockClient);
    expect(outcome.sentToLlmCount).toBe(3);
    expect(scoreMatches).toHaveBeenCalledTimes(1);
    const callPayload = scoreMatches.mock.calls[0][0];
    expect(callPayload.candidates).toHaveLength(3);
    expect(outcome.qualifyingMatches.map((m) => m.id)).toEqual(['f-1', 'f-2']);
  });
});
