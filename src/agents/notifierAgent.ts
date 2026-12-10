import type {
  AgentActivityEvent,
  CaseNotification,
  CaseStatus,
  HandoverPlan,
  ItemReport,
} from '../types/index.ts';
import { canRevealContactInfo } from '../lib/privacy.ts';

export interface NotifierOutcome {
  notifications: CaseNotification[];
  event: AgentActivityEvent;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Notifier Agent: creates in-app notifications for both parties.
 * Strictly withholds finder contact until the case status is VERIFIED / HANDOVER / CLOSED.
 */
export function runNotifierAgent(params: {
  caseId: string;
  caseNumber: string;
  status: CaseStatus;
  eventKind: 'match_opened' | 'verified' | 'retry' | 'locked' | 'escalated' | 'handover' | 'closed';
  lostReport: ItemReport;
  foundReport: ItemReport;
  scoreLabel?: string;
  handover?: HandoverPlan | null;
}): NotifierOutcome {
  const revealsContact = canRevealContactInfo(params.status);
  const now = new Date().toISOString();
  const notifications: CaseNotification[] = [];

  const ownerName = params.lostReport.contact.name;

  const formatContactDetails = (contact: ItemReport['contact']) => {
    const extras = [contact.email, contact.phone].filter((v) => v && v.trim().length > 0);
    return extras.length > 0 ? `${contact.name} (${extras.join(', ')})` : contact.name;
  };

  if (params.eventKind === 'match_opened') {
    notifications.push(
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'owner',
        title: `Match pinned for ${ownerName} (${params.scoreLabel ?? ''})`,
        body: `A matching found item was located nearby. Click "Verify Ownership" to answer 3 blind questions. Finder contact remains hidden until VERIFIED.`,
        createdAt: now,
        read: false,
        includesContact: false,
      },
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'finder',
        title: `Possible owner matched (${ownerName})`,
        body: `A lost report matched your found item. Your contact details remain completely hidden unless ownership verification passes.`,
        createdAt: now,
        read: false,
        includesContact: false,
      },
    );
  } else if (params.eventKind === 'verified') {
    const finderInfo = revealsContact
      ? ` Finder contact unlocked: ${formatContactDetails(params.foundReport.contact)}.`
      : '';
    const ownerInfo = revealsContact
      ? ` Owner contact unlocked: ${formatContactDetails(params.lostReport.contact)}.`
      : '';
    notifications.push(
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'owner',
        title: `VERIFIED — ${ownerName}'s ownership confirmed (${params.scoreLabel ?? ''})`,
        body: `Blind verification passed.${finderInfo}`,
        createdAt: now,
        read: false,
        includesContact: revealsContact,
      },
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'finder',
        title: `VERIFIED — ${ownerName} confirmed as owner`,
        body: `Ownership verified (${params.scoreLabel ?? ''}).${ownerInfo}`,
        createdAt: now,
        read: false,
        includesContact: revealsContact,
      },
    );
  } else if (params.eventKind === 'retry') {
    notifications.push({
      id: uid('notif'),
      caseId: params.caseId,
      recipient: 'owner',
      title: `Fresh verification questions for ${ownerName}`,
      body: `Score ${params.scoreLabel ?? ''} was below 80%. Fresh questions have been prepared; finder contact stays private.`,
      createdAt: now,
      read: false,
      includesContact: false,
    });
  } else if (params.eventKind === 'locked' || params.eventKind === 'escalated') {
    const label = params.eventKind === 'locked' ? 'LOCKED' : 'ESCALATED';
    notifications.push(
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'owner',
        title: `${label} — ${ownerName}'s verification ended`,
        body:
          params.eventKind === 'locked'
            ? `After 3 attempts (${params.scoreLabel ?? ''}), this claim has been locked to protect the item. Finder contact was never shared.`
            : `After 3 attempts (${params.scoreLabel ?? ''}), this partial match has been escalated for human review. Finder contact remains hidden.`,
        createdAt: now,
        read: false,
        includesContact: false,
      },
      {
        id: uid('notif'),
        caseId: params.caseId,
        recipient: 'finder',
        title: `${label} — Privacy maintained (${params.caseNumber})`,
        body: `Claimant exhausted 3 verification attempts. Your contact details remain strictly private.`,
        createdAt: now,
        read: false,
        includesContact: false,
      },
    );
  } else if (params.eventKind === 'handover' && params.handover) {
    notifications.push({
      id: uid('notif'),
      caseId: params.caseId,
      recipient: 'both',
      title: `Safe public handover proposed for ${ownerName}`,
      body: `Meet at ${params.handover.placeName} during ${params.handover.daytimeWindow}. Verified contact details are available on the dossier.`,
      createdAt: now,
      read: false,
      includesContact: revealsContact,
    });
  } else if (params.eventKind === 'closed') {
    notifications.push({
      id: uid('notif'),
      caseId: params.caseId,
      recipient: 'both',
      title: `CLOSED — ${ownerName}'s item recovered`,
      body: `Handover confirmed and ${ownerName}'s case (${params.caseNumber}) has been marked CLOSED.`,
      createdAt: now,
      read: false,
      includesContact: revealsContact,
    });
  }

  const event: AgentActivityEvent = {
    id: uid('evt-notify'),
    caseId: params.caseId,
    agent: 'Notifier Agent',
    action: `Dispatched ${notifications.length} in-app notification${notifications.length === 1 ? '' : 's'} (${params.eventKind.replace('_', ' ')})`,
    reasoning: revealsContact
      ? 'Case is VERIFIED — released finder and owner contact info for handover coordination.'
      : 'Privacy lock active — finder contact details remain strictly hidden before VERIFIED.',
    timestamp: now,
    tone: revealsContact ? 'success' : 'neutral',
  };

  return { notifications, event };
}
