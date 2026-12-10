import type { AgentActivityEvent, IntakeExtraction, ItemReport } from '../types/index.ts';
import { type AgentApiClient, geminiApiClient } from '../services/geminiApiClient.ts';

export interface IntakeOutcome {
  extraction: IntakeExtraction;
  event: AgentActivityEvent;
  offlineFallback: boolean;
}

/**
 * Intake Agent: inspects photo + description via Gemini and returns structured
 * attributes plus photo-only `hidden_details` reserved for blind ownership verification.
 */
export async function runIntakeAgent(
  caseId: string,
  report: ItemReport,
  client: AgentApiClient = geminiApiClient,
): Promise<IntakeOutcome> {
  const { extraction, offlineFallback } = await client.analyzeIntake({
    description: report.description,
    kind: report.kind,
    photoUrl: report.photoUrl,
  });

  const hiddenCount = extraction.hidden_details.length;
  const traitSummary = [
    `category: ${extraction.category}`,
    `brand: ${extraction.brand ?? 'null'}`,
    `color: ${extraction.color ?? 'null'}`,
  ].join(', ');

  const event: AgentActivityEvent = {
    id: `evt-intake-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caseId,
    agent: 'Intake Agent',
    action: `Extracted ${extraction.category} profile (${hiddenCount} private photo detail${hiddenCount === 1 ? '' : 's'} sealed)`,
    reasoning: `Observed ${traitSummary}. Recorded ${extraction.public_details.length} public trait(s) and withheld ${hiddenCount} photo-only verification detail(s) from public view.`,
    timestamp: new Date().toISOString(),
    tone: 'neutral',
    offlineFallback,
  };

  return { extraction, event, offlineFallback };
}
