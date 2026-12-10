import type {
  GradedVerificationAnswer,
  HandoverPlan,
  IntakeExtraction,
  ItemCategory,
  ItemReport,
  MatchScoreItem,
  VerificationQuestion,
} from '../types/index.ts';
import { ResponseCache, hashInput } from '../lib/cache.ts';

const intakeCache = new ResponseCache<{ extraction: IntakeExtraction; offlineFallback: boolean }>();
const matchCache = new ResponseCache<{ matches: MatchScoreItem[]; offlineFallback: boolean }>();
const questionCache = new ResponseCache<{
  questions: VerificationQuestion[];
  offlineFallback: boolean;
}>();
const recoveryCache = new ResponseCache<{ plan: HandoverPlan; offlineFallback: boolean }>();

async function postApi<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export interface AgentApiClient {
  analyzeIntake(params: {
    description: string;
    kind: 'lost' | 'found';
    photoUrl: string;
  }): Promise<{ extraction: IntakeExtraction; offlineFallback: boolean }>;

  scoreMatches(params: {
    source: ItemReport;
    candidates: Array<{ candidate: ItemReport; distanceKm: number; timeDeltaHours: number }>;
  }): Promise<{ matches: MatchScoreItem[]; offlineFallback: boolean }>;

  generateQuestions(params: {
    category: ItemCategory;
    publicDescription: string;
    hiddenDetails: string[];
    attemptNumber: number;
    previousQuestions?: string[];
  }): Promise<{ questions: VerificationQuestion[]; offlineFallback: boolean }>;

  gradeAnswers(params: {
    caseId: string;
    hiddenDetails: string[];
    questions: VerificationQuestion[];
    answers: string[];
  }): Promise<{
    gradedAnswers: GradedVerificationAnswer[];
    summary: string;
    offlineFallback: boolean;
  }>;

  planRecovery(params: {
    itemTitle: string;
    lostPlace: string;
    foundPlace: string;
    midpointLat: number;
    midpointLng: number;
  }): Promise<{ plan: HandoverPlan; offlineFallback: boolean }>;

  transcribeVoiceReport(params: {
    audioBase64: string;
    mimeType: string;
  }): Promise<{
    transcript: string;
    suggestedKind: 'lost' | 'found' | null;
    suggestedPlace: string | null;
    offlineFallback: boolean;
  }>;

  resetServerLimits(): Promise<void>;
  clearCaches(): void;
}

export const geminiApiClient: AgentApiClient = {
  async analyzeIntake(params) {
    const key = hashInput(
      `intake:${params.kind}:${params.description}:${params.photoUrl.slice(0, 96)}:${params.photoUrl.length}`,
    );
    return intakeCache.getOrCompute(key, () => postApi('/api/agents/intake', params));
  },

  async scoreMatches(params) {
    const candIds = params.candidates
      .map((c) => `${c.candidate.id}:${c.distanceKm.toFixed(2)}`)
      .sort()
      .join('|');
    const key = hashInput(`match:${params.source.id}:${params.source.description}:${candIds}`);
    return matchCache.getOrCompute(key, () => postApi('/api/agents/match', params));
  },

  async generateQuestions(params) {
    const key = hashInput(
      `vq:${params.category}:${params.attemptNumber}:${params.hiddenDetails.join('|')}:${(params.previousQuestions ?? []).join('|')}`,
    );
    return questionCache.getOrCompute(key, () =>
      postApi('/api/agents/verify/questions', params),
    );
  },

  async gradeAnswers(params) {
    return postApi('/api/agents/verify/grade', params);
  },

  async planRecovery(params) {
    const key = hashInput(`rec:${params.itemTitle}:${params.lostPlace}:${params.foundPlace}`);
    return recoveryCache.getOrCompute(key, () => postApi('/api/agents/recovery', params));
  },

  async transcribeVoiceReport(params) {
    return postApi('/api/agents/transcribe', params);
  },

  async resetServerLimits() {
    await postApi('/api/demo/reset-limits', {});
  },

  clearCaches() {
    intakeCache.clear();
    matchCache.clear();
    questionCache.clear();
    recoveryCache.clear();
  },
};
