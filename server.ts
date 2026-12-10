import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type IntakeImagePayload,
  hasGeminiApiKey,
  runServerGenerateQuestions,
  runServerGradeAnswers,
  runServerIntake,
  runServerMatcher,
  runServerRecovery,
  runServerTranscribeVoice,
} from './src/services/geminiServer.ts';
import type { ItemCategory, ItemReport, VerificationQuestion } from './src/types/index.ts';
import { ResponseCache, hashInput } from './src/lib/cache.ts';
import { MAX_VERIFICATION_ATTEMPTS } from './src/lib/decision.ts';
import { isValidCoordinate, roundCoordinate } from './src/lib/haversine.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  TEXT_LIMITS,
  sanitizeUserText,
  validateAudioUpload,
} from './src/lib/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT ?? 3000);
const ASSETS_IMAGES_DIR = path.resolve(__dirname, 'src', 'assets', 'images');

// ---------------------------------------------------------------------------
// Rate Limiting & Efficiency Caches
// ---------------------------------------------------------------------------

const VERIFY_COOLDOWN_MS = 2000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const VERIFY_MAX_PER_IP = 20;
const AI_ENDPOINT_MAX_PER_IP = 60;
const RESET_MAX_PER_IP = 10;

interface IpRateRecord {
  timestamps: number[];
  lastAt: number;
}

const ipVerifyRates = new Map<string, IpRateRecord>();
const ipGeneralRates = new Map<string, number[]>();
const ipResetRates = new Map<string, number[]>();
const caseAttemptCounts = new Map<string, number>();

// Server-side deterministic LRU/TTL caches to prevent redundant Gemini API calls
const serverIntakeCache = new ResponseCache<Awaited<ReturnType<typeof runServerIntake>>>(
  15 * 60 * 1000,
);
const serverMatchCache = new ResponseCache<Awaited<ReturnType<typeof runServerMatcher>>>(
  15 * 60 * 1000,
);
const serverRecoveryCache = new ResponseCache<Awaited<ReturnType<typeof runServerRecovery>>>(
  30 * 60 * 1000,
);

function checkSlidingWindowRate(
  store: Map<string, number[]>,
  ip: string,
  maxRequests: number,
  windowMs: number = RATE_WINDOW_MS,
): { ok: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const recent = (store.get(ip) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.set(ip, recent);
    return { ok: false, remaining: 0, retryAfterSec };
  }
  recent.push(now);
  store.set(ip, recent);
  return { ok: true, remaining: Math.max(0, maxRequests - recent.length), retryAfterSec: 0 };
}

function createRateLimitMiddleware(store: Map<string, number[]>, maxRequests: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const check = checkSlidingWindowRate(store, ip, maxRequests);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    if (!check.ok) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait briefly before making another AI request.',
      });
      return;
    }
    next();
  };
}

function checkVerifyRate(ip: string, caseId: string): { ok: boolean; status?: number; message?: string } {
  const used = caseAttemptCounts.get(caseId) ?? 0;
  if (used >= MAX_VERIFICATION_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      message: `Verification limit (${MAX_VERIFICATION_ATTEMPTS} attempts) reached for this case.`,
    };
  }

  const now = Date.now();
  const rec = ipVerifyRates.get(ip) ?? { timestamps: [], lastAt: 0 };
  if (now - rec.lastAt < VERIFY_COOLDOWN_MS) {
    return {
      ok: false,
      status: 429,
      message: 'Please wait a moment before submitting another verification attempt.',
    };
  }

  const recent = rec.timestamps.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= VERIFY_MAX_PER_IP) {
    return {
      ok: false,
      status: 429,
      message: 'Verification rate limit reached. Please retry shortly.',
    };
  }

  recent.push(now);
  ipVerifyRates.set(ip, { timestamps: recent, lastAt: now });
  return { ok: true };
}

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function parseImagePayload(photoUrl: unknown): IntakeImagePayload | undefined {
  if (typeof photoUrl !== 'string' || !photoUrl.trim()) {
    return undefined;
  }

  if (photoUrl.startsWith('/src/assets/images/')) {
    const fileName = path.basename(photoUrl);
    const resolved = path.resolve(ASSETS_IMAGES_DIR, fileName);
    if (!resolved.startsWith(ASSETS_IMAGES_DIR + path.sep) || !fs.existsSync(resolved)) {
      throw new Error('Referenced evidence image was not found.');
    }
    const stat = fs.statSync(resolved);
    if (stat.size > MAX_IMAGE_SIZE_BYTES) {
      throw new Error('Evidence image exceeds 5 MB limit.');
    }
    const ext = path.extname(fileName).toLowerCase();
    const mimeType: IntakeImagePayload['mimeType'] =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return {
      mimeType,
      base64Data: fs.readFileSync(resolved).toString('base64'),
    };
  }

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(photoUrl);
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP base64 images are accepted.');
  }

  const mimeType = match[1] as IntakeImagePayload['mimeType'];
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)) {
    throw new Error('Unsupported image MIME type.');
  }

  const base64Data = match[2];
  const decoded = Buffer.from(base64Data, 'base64');
  if (decoded.length === 0 || decoded.length > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image must be 5 MB or smaller.');
  }
  if (!hasValidMagicBytes(decoded, mimeType)) {
    throw new Error('Image binary header does not match declared JPEG/PNG/WebP type.');
  }

  return { mimeType, base64Data };
}

function sanitizeIncomingReport(raw: unknown): ItemReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeUserText(String(obj.id ?? ''), 64);
  const kind = obj.kind === 'lost' || obj.kind === 'found' ? obj.kind : null;
  const description = sanitizeUserText(String(obj.description ?? ''), TEXT_LIMITS.descriptionMax);
  const loc = obj.location as Record<string, unknown> | undefined;
  const lat = Number(loc?.lat);
  const lng = Number(loc?.lng);
  if (!id || !kind || !description || !loc || !isValidCoordinate(lat, lng)) {
    return null;
  }

  const intakeRaw = obj.intake as Record<string, unknown> | null | undefined;
  return {
    id,
    kind,
    status: obj.status === 'matched' || obj.status === 'closed' ? obj.status : 'open',
    title: sanitizeUserText(String(obj.title ?? ''), 120),
    description,
    occurredAt: sanitizeUserText(String(obj.occurredAt ?? ''), 64),
    location: {
      name: sanitizeUserText(String(loc.name ?? ''), TEXT_LIMITS.placeNameMax),
      lat,
      lng,
    },
    photoUrl: '',
    photoAlt: '',
    contact: { name: '', email: '', phone: '' },
    intake: intakeRaw
      ? {
          category: (sanitizeUserText(String(intakeRaw.category ?? 'other'), 20) as ItemCategory),
          brand: typeof intakeRaw.brand === 'string' ? sanitizeUserText(intakeRaw.brand, 80) : null,
          color: typeof intakeRaw.color === 'string' ? sanitizeUserText(intakeRaw.color, 60) : null,
          condition:
            typeof intakeRaw.condition === 'string'
              ? sanitizeUserText(intakeRaw.condition, 60)
              : null,
          distinguishing_marks: Array.isArray(intakeRaw.distinguishing_marks)
            ? intakeRaw.distinguishing_marks
                .slice(0, 6)
                .map((m) => sanitizeUserText(String(m), 180))
            : [],
          public_details: Array.isArray(intakeRaw.public_details)
            ? intakeRaw.public_details.slice(0, 6).map((d) => sanitizeUserText(String(d), 180))
            : [],
          hidden_details: [],
        }
      : null,
    createdAt: sanitizeUserText(String(obj.createdAt ?? ''), 64),
  };
}

function mapError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'Agent request failed.';
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
    return { status: 403, message: 'Gemini API key was rejected. Check Settings > Secrets.' };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: 'Gemini API quota reached. Please try again shortly.' };
  }
  return { status: 500, message: 'Unable to complete the agent request right now.' };
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security Headers Middleware (OWASP hardening)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self), camera=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  const aiRateLimit = createRateLimitMiddleware(ipGeneralRates, AI_ENDPOINT_MAX_PER_IP);
  const resetRateLimit = createRateLimitMiddleware(ipResetRates, RESET_MAX_PER_IP);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, mode: hasGeminiApiKey() ? 'gemini' : 'offline-fallback' });
  });

  app.post('/api/agents/intake', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { description, kind, photoUrl } = req.body ?? {};
      if (kind !== 'lost' && kind !== 'found') {
        res.status(400).json({ error: 'Kind must be "lost" or "found".' });
        return;
      }

      const cleanDesc = sanitizeUserText(String(description ?? ''), TEXT_LIMITS.descriptionMax);
      if (cleanDesc.length < TEXT_LIMITS.descriptionMin) {
        res.status(400).json({ error: 'Description does not meet minimum length requirements.' });
        return;
      }

      let image: IntakeImagePayload | undefined;
      try {
        image = parseImagePayload(photoUrl);
      } catch (e: unknown) {
        res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid image upload.' });
        return;
      }

      const cacheKey = hashInput(
        `srv-intake:${kind}:${cleanDesc}:${image?.mimeType ?? ''}:${image?.base64Data.slice(0, 128) ?? ''}:${image?.base64Data.length ?? 0}`,
      );
      const result = await serverIntakeCache.getOrCompute(cacheKey, () =>
        runServerIntake({ description: cleanDesc, kind, image }),
      );
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agents/match', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { source, candidates } = req.body ?? {};
      const cleanSource = sanitizeIncomingReport(source);
      if (!cleanSource || !Array.isArray(candidates)) {
        res.status(400).json({ error: 'Valid source report and candidate list are required.' });
        return;
      }
      if (candidates.length > 3) {
        res.status(400).json({ error: 'Matcher accepts at most 3 nearest candidates.' });
        return;
      }

      const sanitizedCandidates: Array<{
        candidate: ItemReport;
        distanceKm: number;
        timeDeltaHours: number;
      }> = [];
      for (const entry of candidates) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Record<string, unknown>;
        const cleanCandidate = sanitizeIncomingReport(obj.candidate);
        const distanceKm = Number(obj.distanceKm);
        const timeDeltaHours = Number(obj.timeDeltaHours);
        if (
          !cleanCandidate ||
          !Number.isFinite(distanceKm) ||
          distanceKm < 0 ||
          distanceKm > 5.05 ||
          !Number.isFinite(timeDeltaHours) ||
          timeDeltaHours < 0
        ) {
          continue;
        }
        sanitizedCandidates.push({ candidate: cleanCandidate, distanceKm, timeDeltaHours });
      }

      const cacheKey = hashInput(
        `srv-match:${cleanSource.id}:${cleanSource.description}:${sanitizedCandidates
          .map((c) => `${c.candidate.id}:${c.distanceKm.toFixed(2)}`)
          .join('|')}`,
      );
      const result = await serverMatchCache.getOrCompute(cacheKey, () =>
        runServerMatcher(cleanSource, sanitizedCandidates),
      );
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agents/verify/questions', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { category, publicDescription, hiddenDetails, attemptNumber, previousQuestions } =
        req.body ?? {};
      if (!Array.isArray(hiddenDetails)) {
        res.status(400).json({ error: 'hiddenDetails array is required.' });
        return;
      }

      const result = await runServerGenerateQuestions({
        category: (category ?? 'other') as ItemCategory,
        publicDescription: sanitizeUserText(String(publicDescription ?? ''), TEXT_LIMITS.descriptionMax),
        hiddenDetails: hiddenDetails.slice(0, 6).map((d: unknown) => sanitizeUserText(String(d), 180)),
        attemptNumber: Math.max(1, Math.min(MAX_VERIFICATION_ATTEMPTS, Number(attemptNumber) || 1)),
        previousQuestions: Array.isArray(previousQuestions)
          ? previousQuestions.slice(0, 9).map((q: unknown) => sanitizeUserText(String(q), 220))
          : [],
      });
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agents/verify/grade', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { caseId, hiddenDetails, questions, answers } = req.body ?? {};
      const safeCaseId = sanitizeUserText(String(caseId ?? ''), 64);
      if (!safeCaseId) {
        res.status(400).json({ error: 'Valid caseId is required.' });
        return;
      }

      const rate = checkVerifyRate(req.ip || 'unknown', safeCaseId);
      if (!rate.ok) {
        res.status(rate.status ?? 429).json({ error: rate.message });
        return;
      }

      if (!Array.isArray(questions) || questions.length !== 3 || !Array.isArray(answers) || answers.length !== 3) {
        res.status(400).json({ error: 'Exactly 3 questions and 3 answers are required.' });
        return;
      }

      const cleanAnswers = answers.map((a: unknown) =>
        sanitizeUserText(String(a ?? ''), TEXT_LIMITS.verificationAnswerMax),
      );
      if (cleanAnswers.some((a) => a.length < TEXT_LIMITS.verificationAnswerMin)) {
        res.status(400).json({ error: 'All 3 verification answers must be provided.' });
        return;
      }

      const result = await runServerGradeAnswers({
        hiddenDetails: Array.isArray(hiddenDetails)
          ? hiddenDetails.slice(0, 6).map((d: unknown) => sanitizeUserText(String(d), 180))
          : [],
        questions: questions as VerificationQuestion[],
        answers: cleanAnswers,
      });

      caseAttemptCounts.set(safeCaseId, (caseAttemptCounts.get(safeCaseId) ?? 0) + 1);
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agents/recovery', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { itemTitle, lostPlace, foundPlace, midpointLat, midpointLng } = req.body ?? {};
      const lat = Number(midpointLat);
      const lng = Number(midpointLng);
      if (!isValidCoordinate(lat, lng)) {
        res.status(400).json({ error: 'Valid coordinates are required.' });
        return;
      }

      const safeTitle = sanitizeUserText(String(itemTitle ?? ''), 120);
      const safeLost = sanitizeUserText(String(lostPlace ?? ''), TEXT_LIMITS.placeNameMax);
      const safeFound = sanitizeUserText(String(foundPlace ?? ''), TEXT_LIMITS.placeNameMax);
      const approxLat = roundCoordinate(lat);
      const approxLng = roundCoordinate(lng);

      const cacheKey = hashInput(`srv-rec:${safeTitle}:${safeLost}:${safeFound}:${approxLat}:${approxLng}`);
      const result = await serverRecoveryCache.getOrCompute(cacheKey, () =>
        runServerRecovery({
          itemTitle: safeTitle,
          lostPlace: safeLost,
          foundPlace: safeFound,
          approxLat,
          approxLng,
        }),
      );
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agents/transcribe', aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || typeof mimeType !== 'string' || !audioBase64.trim()) {
        res.status(400).json({ error: 'Audio recording data and MIME type are required.' });
        return;
      }

      const decoded = Buffer.from(audioBase64, 'base64');
      const check = validateAudioUpload(mimeType, decoded.length, audioBase64);
      if (!check.valid || !check.normalizedMime) {
        res.status(400).json({ error: check.error ?? 'Invalid audio recording.' });
        return;
      }

      const result = await runServerTranscribeVoice({
        audioBase64: audioBase64.trim(),
        mimeType: check.normalizedMime,
      });
      res.json(result);
    } catch (err: unknown) {
      const { status, message } = mapError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/demo/reset-limits', resetRateLimit, (req: Request, res: Response) => {
    // Only reset demo seed case counters & server response caches; never clear IP brute-force history
    const { caseId } = req.body ?? {};
    if (typeof caseId === 'string' && caseId.startsWith('case-sh-')) {
      caseAttemptCounts.delete(caseId);
    } else {
      for (const key of caseAttemptCounts.keys()) {
        if (key.startsWith('case-sh-')) {
          caseAttemptCounts.delete(key);
        }
      }
    }
    serverIntakeCache.clear();
    serverMatchCache.clear();
    res.json({ ok: true });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if ('type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Upload exceeds the 5 MB image / 6 MB audio limit.' });
      return;
    }
    res.status(400).json({ error: 'Malformed request body.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        etag: true,
      }),
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sherlock server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
