import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LocateFixed, Upload } from 'lucide-react';
import { DEMO_LANDMARKS, SAMPLE_LOST_PRESETS } from '../lib/seedData.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  TEXT_LIMITS,
  validateImageUpload,
  validateReportForm,
} from '../lib/validation.ts';
import type { ReportFormInput } from '../types/index.ts';
import { createAsyncActionGuard } from '../utils/debounce.ts';
import { EvidenceImage } from './EvidenceImage.tsx';
import { VoiceIntakeButton } from './VoiceIntakeButton.tsx';

interface ReportFormProps {
  busy: boolean;
  defaultContactName?: string;
  draftPreset?: { nonce: number; input: ReportFormInput; note: string } | null;
  onSubmitReport: (input: ReportFormInput) => Promise<{ matchedCount: number }>;
}

function defaultDateTimeLocal(): string {
  const d = new Date(Date.now() - 60 * 60 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function emptyInput(): ReportFormInput {
  return {
    kind: 'lost',
    description: '',
    occurredAt: defaultDateTimeLocal(),
    placeName: '',
    lat: '',
    lng: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    photoDataUrl: '',
    photoMimeType: '',
    photoSizeBytes: 0,
  };
}

/**
 * Noir Evidence Board Report Form:
 * - Lost / Found selector, photo upload (JPEG/PNG/WebP <= 5 MB), description, datetime,
 *   place name, lat/lng + "Use my location", and contact details.
 * - Every input explicitly labeled; errors announced via an ARIA live region.
 */
export function ReportForm({
  busy,
  defaultContactName,
  draftPreset,
  onSubmitReport,
}: ReportFormProps) {
  const [form, setForm] = useState<ReportFormInput>(() => emptyInput());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  const [showCoords, setShowCoords] = useState(false);
  const ownerInputRef = useRef<HTMLInputElement | null>(null);
  const submitGuardRef = useRef(createAsyncActionGuard(500));

  // Pre-populate owner/finder name from signed-in Google account when input is empty
  useEffect(() => {
    if (!defaultContactName) return;
    setForm((prev) => (prev.contactName.trim() ? prev : { ...prev, contactName: defaultContactName }));
  }, [defaultContactName]);

  useEffect(() => {
    if (!draftPreset) return;
    setForm(draftPreset.input);
    setErrors({});
    setSubmitNote(null);
    setGeoNote(draftPreset.note);
    window.setTimeout(() => {
      ownerInputRef.current?.focus();
      ownerInputRef.current?.select();
    }, 120);
  }, [draftPreset]);

  const setField = <K extends keyof ReportFormInput>(key: K, value: ReportFormInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key] && !(key === 'lat' || key === 'lng')) return prev;
      const next = { ...prev };
      delete next[key];
      if (key === 'lat' || key === 'lng') delete next.coordinates;
      return next;
    });
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    const pre = validateImageUpload(file.type, file.size);
    if (!pre.valid) {
      setErrors((prev) => ({ ...prev, photo: pre.error ?? 'Invalid image upload.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const full = validateImageUpload(file.type, file.size, dataUrl);
      if (!full.valid) {
        setErrors((prev) => ({ ...prev, photo: full.error ?? 'Invalid image encoding.' }));
        return;
      }
      setForm((prev) => ({
        ...prev,
        photoDataUrl: dataUrl,
        photoMimeType: file.type,
        photoSizeBytes: file.size,
      }));
      setErrors((prev) => {
        const next = { ...prev };
        delete next.photo;
        return next;
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoNote('Geolocation is unavailable in this browser. Pick a landmark or enter coordinates.');
      return;
    }
    setLocating(true);
    setGeoNote('Fetching GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(4),
          lng: pos.coords.longitude.toFixed(4),
          placeName: prev.placeName || 'Current GPS Area',
        }));
        setErrors((prev) => {
          const next = { ...prev };
          delete next.coordinates;
          return next;
        });
        setGeoNote('Coordinates captured. Public displays round to 2 decimals for privacy.');
        setLocating(false);
      },
      () => {
        setGeoNote('Location permission denied. Choose a preset landmark or enter coordinates.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleLandmark = (name: string) => {
    const spot = DEMO_LANDMARKS.find((l) => l.name === name);
    if (!spot) return;
    setForm((prev) => ({
      ...prev,
      placeName: spot.name,
      lat: String(spot.lat),
      lng: String(spot.lng),
    }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.placeName;
      delete next.coordinates;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSubmitNote(null);
    const check = validateReportForm(form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    try {
      const res = await submitGuardRef.current(() => onSubmitReport(form));
      if (!res) return;
      setSubmitNote(
        res.matchedCount > 0
          ? `Pinned ${res.matchedCount} match ${res.matchedCount === 1 ? 'case' : 'cases'} on the evidence wall below.`
          : 'Report catalogued by Intake Agent. No open opposite-side matches within 5 km yet.',
      );
      setForm(emptyInput());
    } catch {
      // Error surfaced via board status region
    }
  };

  const errorList = Object.values(errors);

  return (
    <form
      id="report-form"
      onSubmit={handleSubmit}
      noValidate
      aria-busy={busy}
      aria-labelledby="report-form-heading"
      className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-5 sm:p-7 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[var(--ink-border)]">
        <div>
          <h3 id="report-form-heading" className="font-display text-2xl font-semibold text-[var(--paper)]">
            File a Report
          </h3>
          <p className="mt-1 text-sm text-[var(--paper-muted)]">
            Submit a lost or found item to launch the Intake and Matcher agents.
          </p>
        </div>

        <div className="w-full sm:w-auto">
          <label htmlFor="sample-preset-select" className="sr-only">
            Load a sample lost report to try
          </label>
          <select
            id="sample-preset-select"
            disabled={busy}
            value=""
            onChange={(e) => {
              const preset = SAMPLE_LOST_PRESETS.find((p) => p.id === e.target.value);
              if (!preset) return;
              setForm(preset.build());
              setErrors({});
              setSubmitNote(null);
              setGeoNote(
                `Loaded sample lost item for ${preset.ownerName}. Feel free to edit the owner name before submitting.`,
              );
            }}
            className="w-full sm:w-auto min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--amber)]/50 bg-[var(--ink)] text-[var(--amber)] hover:bg-[var(--amber)]/10 cursor-pointer"
          >
            <option value="">Try any of the 6 seeded items...</option>
            {SAMPLE_LOST_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ARIA live region for form errors and submission status */}
      <div aria-live="assertive" aria-atomic="true">
        {errorList.length > 0 && (
          <div className="p-3.5 rounded-md bg-[var(--red)]/15 border border-[var(--red)]/50 text-xs sm:text-sm text-[var(--paper)] space-y-1">
            <p className="font-semibold">Please fix the following before submitting:</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {errorList.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {submitNote && (
        <div
          role="status"
          aria-live="polite"
          className="p-3.5 rounded-md bg-[var(--emerald)]/15 border border-[var(--emerald)]/40 text-sm text-[var(--paper)]"
        >
          {submitNote}
        </div>
      )}

      {/* Lost / Found Switch */}
      <fieldset>
        <legend className="text-xs font-medium text-[var(--paper-muted)] mb-2">
          Report classification
        </legend>
        <div className="grid grid-cols-2 gap-2 p-1 rounded-md bg-[var(--ink)] border border-[var(--ink-border)]">
          <button
            type="button"
            onClick={() => setField('kind', 'lost')}
            aria-pressed={form.kind === 'lost'}
            className={`min-h-[42px] px-3 py-2 text-sm font-semibold rounded-xs transition-colors cursor-pointer ${
              form.kind === 'lost'
                ? 'bg-[var(--amber)] text-[var(--ink)]'
                : 'text-[var(--paper-muted)] hover:text-[var(--paper)]'
            }`}
          >
            I lost something
          </button>
          <button
            type="button"
            onClick={() => setField('kind', 'found')}
            aria-pressed={form.kind === 'found'}
            className={`min-h-[42px] px-3 py-2 text-sm font-semibold rounded-xs transition-colors cursor-pointer ${
              form.kind === 'found'
                ? 'bg-[var(--cyan)] text-[var(--ink)]'
                : 'text-[var(--paper-muted)] hover:text-[var(--paper)]'
            }`}
          >
            I found something
          </button>
        </div>
      </fieldset>

      {/* Owner / Finder Name (Primary — no phone number required) */}
      <div className="space-y-1.5">
        <label htmlFor="contact-name" className="block text-sm font-medium text-[var(--paper)]">
          {form.kind === 'lost' ? 'Owner name' : 'Finder name'}
        </label>
        <input
          ref={ownerInputRef}
          id="contact-name"
          type="text"
          value={form.contactName}
          maxLength={TEXT_LIMITS.contactNameMax}
          onChange={(e) => setField('contactName', e.target.value)}
          aria-invalid={Boolean(errors.contactName)}
          aria-describedby={errors.contactName ? 'contact-name-err' : undefined}
          placeholder={form.kind === 'lost' ? 'e.g., Mahesh Reddy' : 'e.g., Rohan Deshmukh'}
          className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
        />
        {errors.contactName && (
          <p id="contact-name-err" className="text-xs text-[var(--red)]">
            {errors.contactName}
          </p>
        )}
      </div>

      {/* Photo Upload */}
      <div className="space-y-2">
        <label htmlFor="evidence-photo" className="block text-sm font-medium text-[var(--paper)]">
          Evidence photo (JPEG, PNG, or WebP, max 5 MB)
        </label>
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="w-36 aspect-[4/3] rounded-md overflow-hidden border border-[var(--ink-border)] bg-[var(--ink)] shrink-0">
            {form.photoDataUrl ? (
              <EvidenceImage
                src={form.photoDataUrl}
                alt="Preview of uploaded evidence photo"
                title="Preview"
                className="w-full h-full"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-[var(--paper-muted)] text-xs p-2 text-center">
                <Upload className="w-5 h-5 mb-1 opacity-70" aria-hidden="true" />
                <span>No photo yet</span>
              </div>
            )}
          </div>
          <div className="flex-1 space-y-1.5 w-full">
            <input
              id="evidence-photo"
              type="file"
              accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
              onChange={(e) => handleFileChange(e.target.files?.[0])}
              aria-invalid={Boolean(errors.photo)}
              aria-describedby={errors.photo ? 'evidence-photo-err' : undefined}
              className="block w-full text-xs sm:text-sm text-[var(--paper-muted)] file:mr-3 file:py-2 file:px-3.5 file:rounded-md file:border file:border-[var(--ink-border)] file:bg-[var(--ink)] file:text-[var(--paper)] file:font-medium hover:file:border-[var(--amber)] cursor-pointer"
            />
            {form.photoSizeBytes > 0 && (
              <p className="font-mono text-xs text-[var(--paper-muted)] tabular-nums">
                {form.photoMimeType} · {(form.photoSizeBytes / 1024).toFixed(0)} KB
              </p>
            )}
            {errors.photo && (
              <p id="evidence-photo-err" className="text-xs text-[var(--red)]">
                {errors.photo}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Description + Voice-to-Report Intake */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="report-desc" className="block text-sm font-medium text-[var(--paper)]">
            Public description
          </label>
          <span className="font-mono text-xs text-[var(--paper-muted)] tabular-nums">
            {form.description.length}/{TEXT_LIMITS.descriptionMax}
          </span>
        </div>

        <VoiceIntakeButton
          disabled={busy}
          onTranscriptReady={({ transcript, suggestedKind, suggestedPlace }) => {
            setForm((prev) => {
              const combined = prev.description.trim()
                ? `${prev.description.trim()} ${transcript}`.slice(0, TEXT_LIMITS.descriptionMax)
                : transcript.slice(0, TEXT_LIMITS.descriptionMax);
              const matchedSpot = suggestedPlace
                ? DEMO_LANDMARKS.find((l) =>
                    l.name.toLowerCase().includes(suggestedPlace.toLowerCase()),
                  )
                : undefined;
              return {
                ...prev,
                kind: suggestedKind ?? prev.kind,
                description: combined,
                placeName:
                  !prev.placeName.trim() && matchedSpot
                    ? matchedSpot.name
                    : !prev.placeName.trim() && suggestedPlace
                      ? suggestedPlace
                      : prev.placeName,
                lat: !prev.lat.trim() && matchedSpot ? String(matchedSpot.lat) : prev.lat,
                lng: !prev.lng.trim() && matchedSpot ? String(matchedSpot.lng) : prev.lng,
              };
            });
            setErrors((prev) => {
              const next = { ...prev };
              delete next.description;
              return next;
            });
          }}
        />

        <textarea
          id="report-desc"
          rows={3}
          value={form.description}
          maxLength={TEXT_LIMITS.descriptionMax}
          onChange={(e) => setField('description', e.target.value)}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? 'report-desc-err' : undefined}
          placeholder="Describe general appearance, material, and context — or tap Dictate by Voice above..."
          className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
        />
        {errors.description && (
          <p id="report-desc-err" className="text-xs text-[var(--red)]">
            {errors.description}
          </p>
        )}
      </div>

      {/* Datetime + Landmark Preset */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="report-datetime" className="block text-sm font-medium text-[var(--paper)]">
            Date &amp; time ({form.kind === 'lost' ? 'lost' : 'found'})
          </label>
          <input
            id="report-datetime"
            type="datetime-local"
            value={form.occurredAt}
            onChange={(e) => setField('occurredAt', e.target.value)}
            aria-invalid={Boolean(errors.occurredAt)}
            aria-describedby={errors.occurredAt ? 'report-datetime-err' : undefined}
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)]"
          />
          {errors.occurredAt && (
            <p id="report-datetime-err" className="text-xs text-[var(--red)]">
              {errors.occurredAt}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="demo-landmark" className="block text-sm font-medium text-[var(--paper)]">
            Demo area landmark (optional)
          </label>
          <select
            id="demo-landmark"
            value=""
            onChange={(e) => handleLandmark(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)]"
          >
            <option value="">Select a Hyderabad area spot...</option>
            {DEMO_LANDMARKS.map((loc) => (
              <option key={loc.name} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Place Name + Use My Location */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div className="sm:col-span-2 space-y-1.5">
          <label htmlFor="report-place" className="block text-sm font-medium text-[var(--paper)]">
            Place name
          </label>
          <input
            id="report-place"
            type="text"
            value={form.placeName}
            maxLength={TEXT_LIMITS.placeNameMax}
            onChange={(e) => setField('placeName', e.target.value)}
            aria-invalid={Boolean(errors.placeName)}
            aria-describedby={errors.placeName ? 'report-place-err' : undefined}
            placeholder="e.g., HITEC City Metro Station Ticket Hall"
            className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
          />
          {errors.placeName && (
            <p id="report-place-err" className="text-xs text-[var(--red)]">
              {errors.placeName}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md border border-[var(--ink-border)] bg-[var(--ink)] text-[var(--paper)] hover:border-[var(--cyan)] hover:text-[var(--cyan)] cursor-pointer whitespace-nowrap"
        >
          <LocateFixed className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />
          {locating ? 'Locating...' : 'Use my location'}
        </button>
      </div>

      {/* Collapsible Manual Coordinates (auto-filled by landmark picker or GPS) */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setShowCoords((prev) => !prev)}
          aria-expanded={showCoords || Boolean(errors.coordinates)}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--paper-muted)] hover:text-[var(--paper)] cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              showCoords || errors.coordinates ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
          <span>
            {form.lat.trim() !== '' &&
            form.lng.trim() !== '' &&
            Number.isFinite(Number(form.lat)) &&
            Number.isFinite(Number(form.lng))
              ? `Location area set (${Number(form.lat).toFixed(2)}, ${Number(form.lng).toFixed(2)}) — edit`
              : 'Enter manual latitude / longitude (optional if landmark or GPS chosen)'}
          </span>
        </button>

        {(showCoords || Boolean(errors.coordinates)) && (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="report-lat" className="block text-xs font-medium text-[var(--paper-muted)]">
                Latitude (-90 to 90)
              </label>
              <input
                id="report-lat"
                type="text"
                inputMode="decimal"
                value={form.lat}
                onChange={(e) => setField('lat', e.target.value)}
                aria-invalid={Boolean(errors.coordinates)}
                aria-describedby={errors.coordinates ? 'report-coords-err' : undefined}
                placeholder="17.4486"
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="report-lng" className="block text-xs font-medium text-[var(--paper-muted)]">
                Longitude (-180 to 180)
              </label>
              <input
                id="report-lng"
                type="text"
                inputMode="decimal"
                value={form.lng}
                onChange={(e) => setField('lng', e.target.value)}
                aria-invalid={Boolean(errors.coordinates)}
                aria-describedby={errors.coordinates ? 'report-coords-err' : undefined}
                placeholder="78.3831"
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
              />
            </div>
          </div>
        )}
      </div>
      {errors.coordinates && (
        <p id="report-coords-err" className="text-xs text-[var(--red)]">
          {errors.coordinates}
        </p>
      )}
      {geoNote && (
        <p role="status" aria-live="polite" className="text-xs text-[var(--paper-muted)]">
          {geoNote}
        </p>
      )}

      {/* Optional Private Contact Details */}
      <div className="pt-4 border-t border-[var(--ink-border)] space-y-3">
        <p className="text-xs text-[var(--paper-muted)]">
          Optional contact channels — finder details always stay hidden until verified (&ge; 80%).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="contact-email" className="block text-xs font-medium text-[var(--paper-muted)]">
              Email (optional)
            </label>
            <input
              id="contact-email"
              type="email"
              value={form.contactEmail}
              maxLength={TEXT_LIMITS.contactEmailMax}
              onChange={(e) => setField('contactEmail', e.target.value)}
              aria-invalid={Boolean(errors.contactEmail)}
              aria-describedby={errors.contactEmail ? 'contact-email-err' : undefined}
              placeholder="name@example.com"
              className="w-full min-h-[40px] px-3 py-2 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
            />
            {errors.contactEmail && (
              <p id="contact-email-err" className="text-xs text-[var(--red)]">
                {errors.contactEmail}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="contact-phone" className="block text-xs font-medium text-[var(--paper-muted)]">
              Phone (optional)
            </label>
            <input
              id="contact-phone"
              type="tel"
              value={form.contactPhone}
              maxLength={TEXT_LIMITS.contactPhoneMax}
              onChange={(e) => setField('contactPhone', e.target.value)}
              aria-invalid={Boolean(errors.contactPhone)}
              aria-describedby={errors.contactPhone ? 'contact-phone-err' : undefined}
              placeholder="Leave blank if using name only"
              className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
            />
            {errors.contactPhone && (
              <p id="contact-phone-err" className="text-xs text-[var(--red)]">
                {errors.contactPhone}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="btn-amber-sheen min-h-[46px] px-6 py-2.5 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          {busy ? 'Agents Investigating...' : 'Submit Report'}
        </button>
      </div>
    </form>
  );
}
