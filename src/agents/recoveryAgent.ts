import type { AgentActivityEvent, HandoverPlan, ItemReport } from '../types/index.ts';
import { type AgentApiClient, geminiApiClient } from '../services/geminiApiClient.ts';

export interface RecoveryOutcome {
  plan: HandoverPlan;
  event: AgentActivityEvent;
  offlineFallback: boolean;
}

/**
 * Recovery Agent: proposes a safe public handover place and daytime window
 * between the lost and found reports, and records handover confirmation.
 */
export async function runRecoveryAgent(
  caseId: string,
  lostReport: ItemReport,
  foundReport: ItemReport,
  client: AgentApiClient = geminiApiClient,
): Promise<RecoveryOutcome> {
  const midpointLat = (lostReport.location.lat + foundReport.location.lat) / 2;
  const midpointLng = (lostReport.location.lng + foundReport.location.lng) / 2;

  const { plan, offlineFallback } = await client.planRecovery({
    itemTitle: foundReport.title,
    lostPlace: lostReport.location.name,
    foundPlace: foundReport.location.name,
    midpointLat,
    midpointLng,
  });

  const event: AgentActivityEvent = {
    id: `evt-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caseId,
    agent: 'Recovery Agent',
    action: `Proposed safe public handover at ${plan.placeName}`,
    reasoning: `Selected a staffed daytime public landmark (${plan.daytimeWindow}) near both reported areas.`,
    timestamp: new Date().toISOString(),
    tone: 'success',
    offlineFallback,
  };

  return { plan, event, offlineFallback };
}

export function closeHandover(
  caseId: string,
  handover: HandoverPlan,
): { plan: HandoverPlan; event: AgentActivityEvent } {
  const confirmedAt = new Date().toISOString();
  return {
    plan: { ...handover, confirmedAt },
    event: {
      id: `evt-close-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      caseId,
      agent: 'Recovery Agent',
      action: 'Handover confirmed — case marked CLOSED',
      reasoning: `Confirmed exchange at ${handover.placeName}. Case archived as CLOSED.`,
      timestamp: confirmedAt,
      tone: 'success',
    },
  };
}
