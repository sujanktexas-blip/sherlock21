import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  orchestrateCloseCase,
  orchestrateNewReport,
  orchestrateOpenVerification,
  orchestrateVerificationSubmission,
} from '../agents/orchestrator.ts';
import { auth, signInWithGoogle, signOutAccount } from '../lib/firebase.ts';
import { createInitialBoardState } from '../lib/seedData.ts';
import { TEXT_LIMITS, sanitizeUserText } from '../lib/validation.ts';
import {
  clearUserCloudRecords,
  ensureUserProfile,
  markNotificationsReadInCloud,
  saveCaseToCloud,
  saveNotificationToCloud,
  saveReportToCloud,
  saveTimelineEventToCloud,
  subscribeUserBoard,
} from '../services/cloudStore.ts';
import { geminiApiClient } from '../services/geminiApiClient.ts';
import type {
  AgentActivityEvent,
  CaseNotification,
  DetectiveCase,
  ItemReport,
  PipelineStage,
  ReportFormInput,
} from '../types/index.ts';

function mergeById<T extends { id: string }>(primary: T[], fallback: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of primary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  for (const item of fallback) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

/**
 * State & Cloud Persistence hook managing the Noir Evidence Board:
 * - Instant seeded demo items when signed out (local mode)
 * - Persistent Firestore cloud sync + Google Sign-In when signed in
 * - Reports, pinned match cases, verification attempts, notifications, and Agent Activity Timeline.
 */
export function useSherlockBoard() {
  const [seedState] = useState(() => createInitialBoardState());
  const [foundItems, setFoundItems] = useState<ItemReport[]>(seedState.foundItems);
  const [lostItems, setLostItems] = useState<ItemReport[]>(seedState.lostItems);
  const [cases, setCases] = useState<DetectiveCase[]>(seedState.cases);
  const [notifications, setNotifications] = useState<CaseNotification[]>(seedState.notifications);
  const [timeline, setTimeline] = useState<AgentActivityEvent[]>(seedState.timeline);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeStage, setActiveStage] = useState<PipelineStage>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [boardError, setBoardError] = useState<string | null>(null);
  const [activeModalCaseId, setActiveModalCaseId] = useState<string | null>(null);
  const [lastAttemptFeedback, setLastAttemptFeedback] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const cloudIdsRef = useRef<{
    reportIds: string[];
    caseIds: string[];
    notificationIds: string[];
    timelineIds: string[];
  }>({
    reportIds: [],
    caseIds: [],
    notificationIds: [],
    timelineIds: [],
  });
  const userReportsRef = useRef<ItemReport[]>([]);
  const communityFoundRef = useRef<ItemReport[]>([]);
  const currentUidRef = useRef<string | null>(null);

  // Sync Firebase Auth state and attach bounded Firestore listeners when signed in
  useEffect(() => {
    let unsubBoard: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      currentUidRef.current = firebaseUser?.uid ?? null;
      setAuthReady(true);

      if (unsubBoard) {
        unsubBoard();
        unsubBoard = null;
      }

      if (!firebaseUser) {
        cloudIdsRef.current = { reportIds: [], caseIds: [], notificationIds: [], timelineIds: [] };
        userReportsRef.current = [];
        communityFoundRef.current = [];
        setSyncing(false);
        return;
      }

      setSyncing(true);
      void ensureUserProfile(firebaseUser).catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Unable to sync account profile.');
      });

      const rebuildFoundList = () => {
        const userFound = userReportsRef.current.filter((r) => r.kind === 'found');
        setFoundItems(
          mergeById(
            [...userFound, ...communityFoundRef.current],
            seedState.foundItems,
          ),
        );
      };

      unsubBoard = subscribeUserBoard(firebaseUser.uid, {
        onReports: (cloudReports) => {
          userReportsRef.current = cloudReports;
          cloudIdsRef.current.reportIds = cloudReports.map((r) => r.id);
          const userLost = cloudReports.filter((r) => r.kind === 'lost');
          setLostItems(mergeById(userLost, seedState.lostItems));
          rebuildFoundList();
          setSyncing(false);
        },
        onCommunityFound: (communityItems) => {
          communityFoundRef.current = communityItems;
          rebuildFoundList();
        },
        onCases: (cloudCases) => {
          cloudIdsRef.current.caseIds = cloudCases.map((c) => c.id);
          setCases(mergeById(cloudCases, seedState.cases));
          setSyncing(false);
        },
        onNotifications: (cloudNotifs) => {
          cloudIdsRef.current.notificationIds = cloudNotifs.map((n) => n.id);
          setNotifications(mergeById(cloudNotifs, seedState.notifications));
        },
        onTimeline: (cloudEvents) => {
          cloudIdsRef.current.timelineIds = cloudEvents.map((e) => e.id);
          setTimeline(mergeById(cloudEvents, seedState.timeline));
        },
        onError: (msg) => {
          setBoardError(msg);
          setSyncing(false);
        },
      });
    });

    return () => {
      unsubAuth();
      if (unsubBoard) unsubBoard();
    };
  }, [seedState]);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Could not complete Google Sign-In. Please allow popups and retry.');
      }
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutAccount();
      const fresh = createInitialBoardState();
      setFoundItems(fresh.foundItems);
      setLostItems(fresh.lostItems);
      setCases(fresh.cases);
      setNotifications(fresh.notifications);
      setTimeline(fresh.timeline);
      setActiveModalCaseId(null);
      setStatusMessage('Signed out. Switched back to local demo evidence board.');
    } catch {
      setAuthError('Unable to sign out cleanly. Please refresh.');
    }
  }, []);

  const pushTimelineEvent = useCallback((event: AgentActivityEvent) => {
    setTimeline((prev) => [event, ...prev]);
    const uid = currentUidRef.current;
    if (uid) {
      void saveTimelineEventToCloud(uid, event).catch(() => {});
    }
  }, []);

  const handleStageChange = useCallback((stage: PipelineStage, message: string) => {
    setActiveStage(stage);
    setStatusMessage(message);
  }, []);

  const allPool = useMemo(() => [...foundItems, ...lostItems], [foundItems, lostItems]);

  const activeModalCase = useMemo(
    () => cases.find((c) => c.id === activeModalCaseId) ?? null,
    [cases, activeModalCaseId],
  );

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const submitReport = useCallback(
    async (input: ReportFormInput): Promise<{ matchedCount: number }> => {
      setBoardError(null);
      const nowIso = new Date().toISOString();
      const cleanDesc = sanitizeUserText(input.description, TEXT_LIMITS.descriptionMax);
      const cleanPlace = sanitizeUserText(input.placeName, TEXT_LIMITS.placeNameMax);

      const firstSentence = cleanDesc.split(/[.!?]/)[0].trim();
      const derivedTitle =
        firstSentence.length > 64 ? `${firstSentence.slice(0, 61)}...` : firstSentence;

      const report: ItemReport = {
        id: `${input.kind}-${Date.now().toString(36)}`,
        kind: input.kind,
        status: 'open',
        title: derivedTitle,
        description: cleanDesc,
        occurredAt: new Date(input.occurredAt).toISOString(),
        location: {
          name: cleanPlace,
          lat: Number(input.lat),
          lng: Number(input.lng),
        },
        photoUrl: input.photoDataUrl,
        photoAlt: `Submitted ${input.kind} item evidence photograph`,
        contact: {
          name: sanitizeUserText(input.contactName, TEXT_LIMITS.contactNameMax),
          email: input.contactEmail.trim(),
          phone: input.contactPhone.trim(),
        },
        intake: null,
        createdAt: nowIso,
      };

      try {
        const res = await orchestrateNewReport({
          report,
          existingPool: allPool,
          nextCaseNumber: 201 + cases.length,
          callbacks: {
            onStageChange: handleStageChange,
            onTimelineEvent: pushTimelineEvent,
          },
        });

        if (res.enrichedReport.kind === 'found') {
          setFoundItems((prev) => [res.enrichedReport, ...prev]);
        } else {
          setLostItems((prev) => [res.enrichedReport, ...prev]);
        }

        if (res.newCases.length > 0) {
          setCases((prev) => [...res.newCases, ...prev]);
        }
        if (res.notifications.length > 0) {
          setNotifications((prev) => [...res.notifications, ...prev]);
        }

        // Persist to Firestore if signed in
        const uid = currentUidRef.current;
        if (uid) {
          setSyncing(true);
          void Promise.all([
            saveReportToCloud(uid, res.enrichedReport),
            ...res.newCases.map((c) => saveCaseToCloud(uid, c)),
            ...res.notifications.map((n) => saveNotificationToCloud(uid, n)),
          ])
            .catch((err) => {
              setBoardError(err instanceof Error ? err.message : 'Cloud sync failed for report.');
            })
            .finally(() => setSyncing(false));
        }

        return { matchedCount: res.newCases.length };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to process report.';
        setBoardError(msg);
        handleStageChange('idle', msg);
        throw err;
      }
    },
    [allPool, cases.length, handleStageChange, pushTimelineEvent],
  );

  const openVerificationModal = useCallback(
    async (caseId: string) => {
      const target = cases.find((c) => c.id === caseId);
      if (!target) return;
      setBoardError(null);
      setLastAttemptFeedback(null);
      setActiveModalCaseId(caseId);

      if (target.status === 'CANDIDATES_FOUND') {
        try {
          const updated = await orchestrateOpenVerification(target, {
            onStageChange: handleStageChange,
            onTimelineEvent: pushTimelineEvent,
          });
          setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          const uid = currentUidRef.current;
          if (uid) {
            void saveCaseToCloud(uid, updated).catch(() => {});
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Could not prepare verification questions.';
          setBoardError(msg);
          handleStageChange('idle', msg);
        }
      }
    },
    [cases, handleStageChange, pushTimelineEvent],
  );

  const closeVerificationModal = useCallback(() => {
    setActiveModalCaseId(null);
    setLastAttemptFeedback(null);
  }, []);

  const submitVerification = useCallback(
    async (caseId: string, answers: string[]) => {
      const target = cases.find((c) => c.id === caseId);
      if (!target) return;
      setBoardError(null);

      try {
        const res = await orchestrateVerificationSubmission(target, answers, {
          onStageChange: handleStageChange,
          onTimelineEvent: pushTimelineEvent,
        });
        setCases((prev) => prev.map((c) => (c.id === res.updatedCase.id ? res.updatedCase : c)));
        if (res.notifications.length > 0) {
          setNotifications((prev) => [...res.notifications, ...prev]);
        }
        setLastAttemptFeedback(res.explanation);

        const uid = currentUidRef.current;
        if (uid) {
          void Promise.all([
            saveCaseToCloud(uid, res.updatedCase),
            ...res.notifications.map((n) => saveNotificationToCloud(uid, n)),
          ]).catch(() => {});
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Verification grading failed.';
        setBoardError(msg);
        handleStageChange('idle', msg);
      }
    },
    [cases, handleStageChange, pushTimelineEvent],
  );

  const markCaseClosed = useCallback(
    (caseId: string) => {
      const target = cases.find((c) => c.id === caseId);
      if (!target) return;
      setBoardError(null);
      try {
        const res = orchestrateCloseCase(target, {
          onStageChange: handleStageChange,
          onTimelineEvent: pushTimelineEvent,
        });
        setCases((prev) => prev.map((c) => (c.id === res.updatedCase.id ? res.updatedCase : c)));
        setFoundItems((prev) =>
          prev.map((item) =>
            item.id === target.foundReport.id ? { ...item, status: 'closed' } : item,
          ),
        );
        if (res.notifications.length > 0) {
          setNotifications((prev) => [...res.notifications, ...prev]);
        }
        setStatusMessage(`Case ${res.updatedCase.caseNumber} confirmed and marked CLOSED.`);

        const uid = currentUidRef.current;
        if (uid) {
          void Promise.all([
            saveCaseToCloud(uid, res.updatedCase),
            ...res.notifications.map((n) => saveNotificationToCloud(uid, n)),
          ]).catch(() => {});
        }
      } catch (err: unknown) {
        setBoardError(err instanceof Error ? err.message : 'Unable to close case.');
      }
    },
    [cases, handleStageChange, pushTimelineEvent],
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const uid = currentUidRef.current;
      if (uid) {
        const cloudSet = new Set(cloudIdsRef.current.notificationIds);
        const cloudNotifs = prev.filter((n) => cloudSet.has(n.id));
        if (cloudNotifs.length > 0) {
          void markNotificationsReadInCloud(uid, cloudNotifs).catch(() => {});
        }
      }
      return prev.map((n) => ({ ...n, read: true }));
    });
  }, []);

  const resetDemoBoard = useCallback(async () => {
    setResetting(true);
    setBoardError(null);
    try {
      geminiApiClient.clearCaches();
      await geminiApiClient.resetServerLimits().catch(() => {});
      const uid = currentUidRef.current;
      if (uid) {
        await clearUserCloudRecords(uid, cloudIdsRef.current);
      }
      const fresh = createInitialBoardState();
      setFoundItems(fresh.foundItems);
      setLostItems(fresh.lostItems);
      setCases(fresh.cases);
      setNotifications(fresh.notifications);
      setTimeline(fresh.timeline);
      setActiveModalCaseId(null);
      setLastAttemptFeedback(null);
      handleStageChange(
        'idle',
        uid
          ? 'Cloud account records cleared and board reset to 6 seeded found items.'
          : 'Evidence board reset to 6 seeded found items.',
      );
    } finally {
      setResetting(false);
    }
  }, [handleStageChange]);

  return {
    user,
    authReady,
    syncing,
    authError,
    signIn: handleSignIn,
    signOut: handleSignOut,
    foundItems,
    lostItems,
    cases,
    notifications,
    unreadNotifications,
    timeline,
    activeStage,
    statusMessage,
    boardError,
    activeModalCase,
    lastAttemptFeedback,
    resetting,
    submitReport,
    openVerificationModal,
    closeVerificationModal,
    submitVerification,
    markCaseClosed,
    markAllNotificationsRead,
    resetDemoBoard,
  };
}
