/**
 * Strict domain models for Sherlock: The Lost & Found Detective.
 */

export type ReportKind = 'lost' | 'found';

export type ItemCategory =
  | 'phone'
  | 'wallet'
  | 'keys'
  | 'bag'
  | 'umbrella'
  | 'headphones'
  | 'other';

export type ItemOpenStatus = 'open' | 'matched' | 'closed';

export type CaseStatus =
  | 'REPORTED'
  | 'CANDIDATES_FOUND'
  | 'VERIFYING'
  | 'VERIFIED'
  | 'HANDOVER'
  | 'CLOSED'
  | 'LOCKED'
  | 'ESCALATED'
  | 'REJECTED';

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export type AnswerGrade = 'correct' | 'partial' | 'wrong';

export type DecisionOutcome = 'VERIFIED' | 'RETRY' | 'LOCKED' | 'ESCALATED';

export type AgentName =
  | 'Intake Agent'
  | 'Matcher Agent'
  | 'Verifier Agent'
  | 'Notifier Agent'
  | 'Recovery Agent';

export type PipelineStage =
  | 'idle'
  | 'intake'
  | 'matcher'
  | 'verifier'
  | 'notifier'
  | 'recovery';

export interface GeoLocation {
  name: string;
  lat: number;
  lng: number;
}

export interface ReporterContact {
  name: string;
  email: string;
  phone: string;
}

/**
 * Structured output returned by the Intake Agent.
 * hidden_details are strictly photo-only facts absent from the public description.
 */
export interface IntakeExtraction {
  category: ItemCategory;
  brand: string | null;
  color: string | null;
  condition?: string | null;
  distinguishing_marks?: string[];
  public_details: string[];
  hidden_details: string[];
}

export interface ItemReport {
  id: string;
  kind: ReportKind;
  status: ItemOpenStatus;
  title: string;
  description: string;
  occurredAt: string; // ISO 8601 timestamp
  location: GeoLocation;
  photoUrl: string;
  photoAlt: string;
  contact: ReporterContact;
  intake: IntakeExtraction | null;
  createdAt: string;
}

export interface HardFilterResult {
  candidate: ItemReport;
  distanceKm: number;
  timeDeltaHours: number;
  passed: boolean;
  rejectionReason?: string;
}

/**
 * Structured output returned by the Matcher Agent per candidate.
 */
export interface MatchScoreItem {
  id: string;
  score: number; // 0-100
  reasons_for: string[];
  reasons_against: string[];
  distanceKm: number;
}

export interface VerificationQuestion {
  id: string;
  difficulty: QuestionDifficulty;
  prompt: string;
}

export interface GradedVerificationAnswer {
  questionId: string;
  difficulty: QuestionDifficulty;
  claimantAnswer: string;
  grade: AnswerGrade;
  feedback: string;
}

export interface VerificationAttempt {
  attemptNumber: number;
  submittedAt: string;
  answers: GradedVerificationAnswer[];
  score: number; // 0.0 to 1.0 (average of correct=1, partial=0.5, wrong=0)
  decision: DecisionOutcome;
  summary: string;
}

export interface VerificationSession {
  questions: VerificationQuestion[];
  attempts: VerificationAttempt[];
  maxAttempts: number;
}

export interface HandoverPlan {
  placeName: string;
  areaHint: string;
  daytimeWindow: string;
  safetyNotes: string[];
  confirmedAt?: string;
}

export interface CaseNotification {
  id: string;
  caseId: string;
  recipient: 'owner' | 'finder' | 'both';
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  includesContact: boolean;
}

export interface AgentActivityEvent {
  id: string;
  caseId: string;
  agent: AgentName;
  action: string;
  reasoning: string;
  scoreLabel?: string;
  timestamp: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
  offlineFallback?: boolean;
}

export interface DetectiveCase {
  id: string;
  caseNumber: string;
  status: CaseStatus;
  lostReport: ItemReport;
  foundReport: ItemReport;
  match: MatchScoreItem;
  verification: VerificationSession | null;
  handover: HandoverPlan | null;
  updatedAt: string;
}

export interface ReportFormInput {
  kind: ReportKind;
  description: string;
  occurredAt: string;
  placeName: string;
  lat: string;
  lng: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  photoDataUrl: string;
  photoMimeType: string;
  photoSizeBytes: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}
