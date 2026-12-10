import type { ReportFormInput, ValidationResult } from '../types/index.ts';
import { isValidCoordinate } from './haversine.ts';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
] as const;

export const MAX_AUDIO_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB

export const TEXT_LIMITS = {
  descriptionMin: 15,
  descriptionMax: 800,
  placeNameMin: 2,
  placeNameMax: 120,
  contactNameMin: 2,
  contactNameMax: 80,
  contactEmailMax: 120,
  contactPhoneMax: 30,
  verificationAnswerMin: 1,
  verificationAnswerMax: 120,
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[+()\-\s\d]{7,30}$/;

/**
 * Sanitizes untrusted user text by stripping ASCII control characters,
 * neutralizing any <untrusted_data> or </untrusted_data> breakout tags, and capping length.
 */
export function sanitizeUserText(raw: string, maxLength: number): string {
  if (typeof raw !== 'string') {
    return '';
  }

  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?untrusted_data[^>]*>/gi, '')
    .replace(/<\/?system[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, maxLength);
}

/**
 * Wraps user-supplied text inside <untrusted_data>...</untrusted_data> tags after
 * stripping any closing/opening delimiter tags inside it to defeat prompt injection.
 */
export function wrapUntrustedData(label: string, raw: string, maxLength: number): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeContent = sanitizeUserText(raw, maxLength);
  return `<untrusted_data field="${safeLabel}">\n${safeContent}\n</untrusted_data>`;
}

/**
 * Validates uploaded image MIME type (JPEG/PNG/WebP), byte size (<= 5 MB), and payload format.
 */
export function validateImageUpload(
  mimeType: string,
  sizeBytes: number,
  dataUrl?: string,
): { valid: boolean; error?: string } {
  const normalizedMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(normalizedMime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return {
      valid: false,
      error: 'Only JPEG, PNG, and WebP images are supported.',
    };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      valid: false,
      error: 'Selected image file is empty.',
    };
  }

  if (sizeBytes > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Image must be 5 MB or smaller.',
    };
  }

  if (dataUrl !== undefined) {
    const isSeedAsset = dataUrl.startsWith('/src/assets/images/') && !dataUrl.includes('..');
    const isAllowedDataUrl = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
    if (!isSeedAsset && !isAllowedDataUrl) {
      return {
        valid: false,
        error: 'Image encoding format is invalid.',
      };
    }
  }

  return { valid: true };
}

/**
 * Strips codec parameters (e.g. "audio/webm;codecs=opus" -> "audio/webm") for MIME checks.
 */
export function normalizeAudioMimeType(mimeType: string): string {
  return mimeType.split(';')[0].toLowerCase().trim();
}

/**
 * Validates uploaded voice recording MIME type, size (<= 6 MB), and base64 format.
 */
export function validateAudioUpload(
  mimeType: string,
  sizeBytes: number,
  base64Data?: string,
): { valid: boolean; normalizedMime?: string; error?: string } {
  const normalized = normalizeAudioMimeType(mimeType);
  if (!ALLOWED_AUDIO_MIME_TYPES.includes(normalized as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return {
      valid: false,
      error: 'Unsupported audio format. Use WebM, MP4, OGG, WAV, or MP3 audio.',
    };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'Audio recording is empty.' };
  }

  if (sizeBytes > MAX_AUDIO_SIZE_BYTES) {
    return { valid: false, error: 'Audio recording must be 6 MB or smaller.' };
  }

  if (base64Data !== undefined && !/^[A-Za-z0-9+/=\s]+$/.test(base64Data)) {
    return { valid: false, error: 'Audio payload encoding is invalid.' };
  }

  return { valid: true, normalizedMime: normalized };
}

/**
 * Validates every input field on the Lost / Found report form.
 */
export function validateReportForm(input: ReportFormInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.kind !== 'lost' && input.kind !== 'found') {
    errors.kind = 'Choose whether you lost or found this item.';
  }

  const description = sanitizeUserText(input.description, TEXT_LIMITS.descriptionMax + 10);
  if (description.length < TEXT_LIMITS.descriptionMin) {
    errors.description = `Describe the item in at least ${TEXT_LIMITS.descriptionMin} characters.`;
  } else if (description.length > TEXT_LIMITS.descriptionMax) {
    errors.description = `Description must be ${TEXT_LIMITS.descriptionMax} characters or fewer.`;
  }

  const parsedTime = Date.parse(input.occurredAt);
  if (!input.occurredAt || Number.isNaN(parsedTime)) {
    errors.occurredAt = 'Enter a valid date and time.';
  } else if (parsedTime > Date.now() + 10 * 60 * 1000) {
    errors.occurredAt = 'Timestamp cannot be in the future.';
  }

  const placeName = sanitizeUserText(input.placeName, TEXT_LIMITS.placeNameMax + 10);
  if (placeName.length < TEXT_LIMITS.placeNameMin) {
    errors.placeName = 'Enter the place or landmark name.';
  } else if (placeName.length > TEXT_LIMITS.placeNameMax) {
    errors.placeName = `Place name must be ${TEXT_LIMITS.placeNameMax} characters or fewer.`;
  }

  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (input.lat.trim() === '' || input.lng.trim() === '' || !isValidCoordinate(lat, lng)) {
    errors.coordinates = 'Enter valid latitude (-90 to 90) and longitude (-180 to 180).';
  }

  const contactName = sanitizeUserText(input.contactName, TEXT_LIMITS.contactNameMax + 10);
  if (contactName.length < TEXT_LIMITS.contactNameMin) {
    errors.contactName =
      input.kind === 'lost' ? 'Enter the owner name.' : 'Enter the finder name.';
  } else if (contactName.length > TEXT_LIMITS.contactNameMax) {
    errors.contactName = `Name must be ${TEXT_LIMITS.contactNameMax} characters or fewer.`;
  }

  const email = input.contactEmail.trim();
  if (email.length > 0 && (!EMAIL_PATTERN.test(email) || email.length > TEXT_LIMITS.contactEmailMax)) {
    errors.contactEmail = 'Enter a valid email address (or leave blank).';
  }

  const phone = input.contactPhone.trim();
  if (phone.length > 0 && (!PHONE_PATTERN.test(phone) || phone.length > TEXT_LIMITS.contactPhoneMax)) {
    errors.contactPhone = 'Enter a valid phone number (or leave blank).';
  }

  if (!input.photoDataUrl) {
    errors.photo = 'Upload an evidence photo (JPEG, PNG, or WebP, max 5 MB).';
  } else {
    const imgRes = validateImageUpload(input.photoMimeType, input.photoSizeBytes, input.photoDataUrl);
    if (!imgRes.valid && imgRes.error) {
      errors.photo = imgRes.error;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates the 3 short ownership verification answers (each concise, non-empty).
 */
export function validateVerificationAnswers(answers: readonly string[]): ValidationResult {
  const errors: Record<string, string> = {};
  if (answers.length !== 3) {
    errors.general = 'Answer all 3 ownership verification questions.';
    return { valid: false, errors };
  }

  answers.forEach((ans, idx) => {
    const clean = sanitizeUserText(ans, TEXT_LIMITS.verificationAnswerMax + 10);
    if (clean.length < TEXT_LIMITS.verificationAnswerMin) {
      errors[`q${idx}`] = `Provide a short answer for question ${idx + 1}.`;
    } else if (clean.length > TEXT_LIMITS.verificationAnswerMax) {
      errors[`q${idx}`] = `Keep answer ${idx + 1} concise (under ${TEXT_LIMITS.verificationAnswerMax} characters).`;
    }
  });

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
