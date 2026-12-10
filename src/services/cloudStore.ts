import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  compressPhotoForCloud,
  db,
  handleFirestoreError,
} from '../lib/firebase.ts';
import { roundCoordinate } from '../lib/haversine.ts';
import type {
  AgentActivityEvent,
  CaseNotification,
  DetectiveCase,
  ItemReport,
} from '../types/index.ts';

export interface CloudBoardSnapshot {
  userReports: ItemReport[];
  userCases: DetectiveCase[];
  userNotifications: CaseNotification[];
  userTimeline: AgentActivityEvent[];
  communityFoundItems: ItemReport[];
}

interface PublicFoundDoc {
  id: string;
  authorUid: string;
  status: 'open' | 'matched' | 'closed';
  title: string;
  description: string;
  category: NonNullable<ItemReport['intake']>['category'];
  brand: string | null;
  color: string | null;
  locationName: string;
  approxLat: number;
  approxLng: number;
  occurredAt: string;
  photoUrl: string;
  photoAlt: string;
  hiddenDetailsCount: number;
  createdAt: string;
}

/**
 * Strips undefined values deeply so Firestore setDoc never rejects optional keys.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const profilePath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const nowIso = new Date().toISOString();
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Detective').slice(0, 100),
        email: (user.email || '').slice(0, 160),
        photoURL: (user.photoURL || '').slice(0, 500),
        role: 'user',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else {
      const existing = snap.data();
      await updateDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || existing.displayName || 'Detective').slice(0, 100),
        email: (user.email || existing.email || '').slice(0, 160),
        photoURL: (user.photoURL || existing.photoURL || '').slice(0, 500),
        role: existing.role || 'user',
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function saveReportToCloud(uid: string, report: ItemReport): Promise<void> {
  const safePhoto = await compressPhotoForCloud(report.photoUrl);
  const reportPath = `users/${uid}/reports/${report.id}`;
  const docPayload = stripUndefined({
    id: report.id,
    ownerUid: uid,
    kind: report.kind,
    status: report.status,
    title: report.title.slice(0, 140),
    description: report.description.slice(0, 900),
    occurredAt: report.occurredAt,
    location: report.location,
    photoUrl: safePhoto,
    photoAlt: report.photoAlt.slice(0, 200),
    contact: report.contact,
    intake: report.intake,
    createdAt: report.createdAt,
  });

  try {
    await setDoc(doc(db, 'users', uid, 'reports', report.id), docPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, reportPath);
  }

  // Publish strictly sanitized non-PII summary for newly submitted found items
  if (report.kind === 'found') {
    const publicPath = `publicFoundItems/${report.id}`;
    const publicPayload: PublicFoundDoc = {
      id: report.id,
      authorUid: uid,
      status: report.status,
      title: report.title.slice(0, 140),
      description: report.description.slice(0, 900),
      category: report.intake?.category ?? 'other',
      brand: report.intake?.brand ?? null,
      color: report.intake?.color ?? null,
      locationName: report.location.name.slice(0, 140),
      approxLat: roundCoordinate(report.location.lat),
      approxLng: roundCoordinate(report.location.lng),
      occurredAt: report.occurredAt,
      photoUrl: safePhoto,
      photoAlt: report.photoAlt.slice(0, 200),
      hiddenDetailsCount: report.intake?.hidden_details.length ?? 0,
      createdAt: report.createdAt,
    };
    try {
      await setDoc(doc(db, 'publicFoundItems', report.id), publicPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, publicPath);
    }
  }
}

export async function saveCaseToCloud(uid: string, dossier: DetectiveCase): Promise<void> {
  const lostPhoto = await compressPhotoForCloud(dossier.lostReport.photoUrl);
  const foundPhoto = await compressPhotoForCloud(dossier.foundReport.photoUrl);
  const casePath = `users/${uid}/cases/${dossier.id}`;
  const payload = stripUndefined({
    id: dossier.id,
    ownerUid: uid,
    caseNumber: dossier.caseNumber,
    status: dossier.status,
    lostReport: { ...dossier.lostReport, photoUrl: lostPhoto },
    foundReport: { ...dossier.foundReport, photoUrl: foundPhoto },
    match: dossier.match,
    verification: dossier.verification,
    handover: dossier.handover,
    updatedAt: dossier.updatedAt,
  });

  try {
    await setDoc(doc(db, 'users', uid, 'cases', dossier.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, casePath);
  }
}

export async function saveNotificationToCloud(
  uid: string,
  notification: CaseNotification,
): Promise<void> {
  const path = `users/${uid}/notifications/${notification.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'notifications', notification.id), {
      ...notification,
      ownerUid: uid,
      title: notification.title.slice(0, 160),
      body: notification.body.slice(0, 800),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markNotificationsReadInCloud(
  uid: string,
  notifications: CaseNotification[],
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.set(
      doc(db, 'users', uid, 'notifications', n.id),
      { ...n, ownerUid: uid, read: true },
      { merge: true },
    );
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications`);
  }
}

export async function saveTimelineEventToCloud(
  uid: string,
  event: AgentActivityEvent,
): Promise<void> {
  const path = `users/${uid}/timeline/${event.id}`;
  const payload = stripUndefined({
    id: event.id,
    ownerUid: uid,
    caseId: event.caseId,
    agent: event.agent,
    action: event.action.slice(0, 160),
    reasoning: event.reasoning.slice(0, 800),
    scoreLabel: event.scoreLabel ? event.scoreLabel.slice(0, 60) : null,
    timestamp: event.timestamp,
    tone: event.tone,
    offlineFallback: Boolean(event.offlineFallback),
  });
  try {
    await setDoc(doc(db, 'users', uid, 'timeline', event.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearUserCloudRecords(
  uid: string,
  ids: {
    reportIds: string[];
    caseIds: string[];
    notificationIds: string[];
    timelineIds: string[];
  },
): Promise<void> {
  const deletes: Array<Promise<void>> = [];
  for (const id of ids.reportIds) {
    deletes.push(deleteDoc(doc(db, 'users', uid, 'reports', id)).catch(() => {}));
    deletes.push(deleteDoc(doc(db, 'publicFoundItems', id)).catch(() => {}));
  }
  for (const id of ids.caseIds) {
    deletes.push(deleteDoc(doc(db, 'users', uid, 'cases', id)).catch(() => {}));
  }
  for (const id of ids.notificationIds) {
    deletes.push(deleteDoc(doc(db, 'users', uid, 'notifications', id)).catch(() => {}));
  }
  for (const id of ids.timelineIds) {
    deletes.push(deleteDoc(doc(db, 'users', uid, 'timeline', id)).catch(() => {}));
  }
  await Promise.all(deletes);
}

/**
 * Subscribes to the signed-in user's private collections + sanitized community found items.
 * All queries are strictly bounded with limit() to control Firestore reads.
 */
export function subscribeUserBoard(
  uid: string,
  callbacks: {
    onReports: (reports: ItemReport[]) => void;
    onCases: (cases: DetectiveCase[]) => void;
    onNotifications: (notifications: CaseNotification[]) => void;
    onTimeline: (events: AgentActivityEvent[]) => void;
    onCommunityFound: (items: ItemReport[]) => void;
    onError: (message: string) => void;
  },
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const reportsQ = query(
    collection(db, 'users', uid, 'reports'),
    orderBy('createdAt', 'desc'),
    limit(40),
  );
  unsubs.push(
    onSnapshot(
      reportsQ,
      (snap) => {
        const items = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            kind: data.kind,
            status: data.status,
            title: data.title,
            description: data.description,
            occurredAt: data.occurredAt,
            location: data.location,
            photoUrl: data.photoUrl || '',
            photoAlt: data.photoAlt || 'Evidence photograph',
            contact: data.contact || { name: 'Detective User', email: '', phone: '' },
            intake: data.intake ?? null,
            createdAt: data.createdAt,
          } as ItemReport;
        });
        callbacks.onReports(items);
      },
      (err) => {
        callbacks.onError(`Cloud sync error (reports): ${err.message}`);
      },
    ),
  );

  const casesQ = query(
    collection(db, 'users', uid, 'cases'),
    orderBy('updatedAt', 'desc'),
    limit(30),
  );
  unsubs.push(
    onSnapshot(
      casesQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            caseNumber: data.caseNumber,
            status: data.status,
            lostReport: data.lostReport,
            foundReport: data.foundReport,
            match: data.match,
            verification: data.verification ?? null,
            handover: data.handover ?? null,
            updatedAt: data.updatedAt,
          } as DetectiveCase;
        });
        callbacks.onCases(list);
      },
      (err) => {
        callbacks.onError(`Cloud sync error (cases): ${err.message}`);
      },
    ),
  );

  const notifsQ = query(
    collection(db, 'users', uid, 'notifications'),
    orderBy('createdAt', 'desc'),
    limit(40),
  );
  unsubs.push(
    onSnapshot(
      notifsQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            caseId: data.caseId,
            recipient: data.recipient,
            title: data.title,
            body: data.body,
            createdAt: data.createdAt,
            read: Boolean(data.read),
            includesContact: Boolean(data.includesContact),
          } as CaseNotification;
        });
        callbacks.onNotifications(list);
      },
      (err) => {
        callbacks.onError(`Cloud sync error (notifications): ${err.message}`);
      },
    ),
  );

  const timelineQ = query(
    collection(db, 'users', uid, 'timeline'),
    orderBy('timestamp', 'desc'),
    limit(50),
  );
  unsubs.push(
    onSnapshot(
      timelineQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            caseId: data.caseId,
            agent: data.agent,
            action: data.action,
            reasoning: data.reasoning,
            scoreLabel: data.scoreLabel ?? undefined,
            timestamp: data.timestamp,
            tone: data.tone,
            offlineFallback: Boolean(data.offlineFallback),
          } as AgentActivityEvent;
        });
        callbacks.onTimeline(list);
      },
      (err) => {
        callbacks.onError(`Cloud sync error (timeline): ${err.message}`);
      },
    ),
  );

  const publicQ = query(
    collection(db, 'publicFoundItems'),
    orderBy('createdAt', 'desc'),
    limit(25),
  );
  unsubs.push(
    onSnapshot(
      publicQ,
      (snap) => {
        const items: ItemReport[] = snap.docs.map((d) => {
          const data = d.data() as PublicFoundDoc;
          return {
            id: data.id,
            kind: 'found',
            status: data.status,
            title: data.title,
            description: data.description,
            occurredAt: data.occurredAt,
            location: {
              name: data.locationName,
              lat: data.approxLat,
              lng: data.approxLng,
            },
            photoUrl: data.photoUrl || '',
            photoAlt: data.photoAlt || 'Community found item evidence',
            contact: { name: 'Verified Community Finder', email: '', phone: '' },
            intake: {
              category: data.category,
              brand: data.brand ?? null,
              color: data.color ?? null,
              public_details: [],
              hidden_details: Array.from(
                { length: Math.max(0, data.hiddenDetailsCount || 0) },
                (_, i) => `Sealed clue #${i + 1}`,
              ),
            },
            createdAt: data.createdAt,
          };
        });
        callbacks.onCommunityFound(items);
      },
      () => {
        // Community found items are supplementary; do not crash private board if empty
      },
    ),
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
