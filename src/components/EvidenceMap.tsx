import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, Eye, MapPin, ShieldCheck } from 'lucide-react';
import { formatRoundedCoords, roundCoordinate } from '../lib/haversine.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import type { DetectiveCase, ItemReport } from '../types/index.ts';

interface EvidenceMapProps {
  foundItems: ItemReport[];
  lostItems: ItemReport[];
  cases: DetectiveCase[];
  onTryFoundItem: (foundItemId: string) => void;
  onInspectCase: (caseId: string) => void;
  onVerifyCase: (caseId: string, trigger: HTMLButtonElement | null) => void;
}

interface MapPinItem {
  id: string;
  pinType: 'found' | 'lost' | 'handover';
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  placeName: string;
  category?: string;
  statusLabel: string;
  foundItemId?: string;
  caseId?: string;
  canVerify?: boolean;
  windowLabel?: string;
}

interface DetachableOverlay {
  setMap: (map: unknown) => void;
}

const HYDERABAD_CENTER = { lat: 17.44, lng: 78.39 };

/**
 * Imperative overlays managed strictly via useRef + useMapsLibrary('maps')
 * (per @vis.gl/react-google-maps guidelines):
 * - 5 km Haversine Search Radius Ring (cyan tinted circle)
 * - Red Evidence Threads connecting matched LOST and FOUND pairs
 */
function EvidenceOverlays({
  showRadius,
  radiusCenterLat,
  radiusCenterLng,
  threadKey,
  threads,
}: {
  showRadius: boolean;
  radiusCenterLat: number;
  radiusCenterLng: number;
  threadKey: string;
  threads: Array<{ id: string; lostLat: number; lostLng: number; foundLat: number; foundLng: number; verified: boolean }>;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circleRef = useRef<DetachableOverlay | null>(null);
  const polylinesRef = useRef<DetachableOverlay[]>([]);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  // Manage 5 km Haversine search ring
  useEffect(() => {
    if (!map || !mapsLib) return;

    if (circleRef.current) {
      circleRef.current.setMap(null);
      circleRef.current = null;
    }

    if (showRadius) {
      circleRef.current = new mapsLib.Circle({
        map,
        center: { lat: radiusCenterLat, lng: radiusCenterLng },
        radius: 5000, // 5 km Haversine hard-filter radius
        strokeColor: '#38bdf8',
        strokeOpacity: 0.72,
        strokeWeight: 1.75,
        fillColor: '#38bdf8',
        fillOpacity: 0.08,
        clickable: false,
      });
    }

    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, [map, mapsLib, showRadius, radiusCenterLat, radiusCenterLng]);

  // Manage red evidence threads linking matched lost & found pins
  useEffect(() => {
    if (!map || !mapsLib) return;

    polylinesRef.current.forEach((line) => line.setMap(null));
    polylinesRef.current = [];

    const nextLines: DetachableOverlay[] = [];
    for (const t of threadsRef.current) {
      const polyline = new mapsLib.Polyline({
        map,
        path: [
          { lat: t.lostLat, lng: t.lostLng },
          { lat: t.foundLat, lng: t.foundLng },
        ],
        geodesic: true,
        strokeColor: t.verified ? '#4ade80' : '#fb7185',
        strokeOpacity: 0.92,
        strokeWeight: t.verified ? 3.2 : 2.6,
        clickable: false,
      });
      nextLines.push(polyline);
    }
    polylinesRef.current = nextLines;

    return () => {
      polylinesRef.current.forEach((line) => line.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, mapsLib, threadKey]);

  return null;
}

/**
 * Interactive Noir Evidence Map powered by Google Maps Platform (@vis.gl/react-google-maps):
 * - Plots privacy-rounded (2-decimal) LOST (amber), FOUND (cyan), and VERIFIED HANDOVER (emerald) markers
 * - Draws red evidence threads between matched items & toggleable 5 km Haversine search ring
 * - Never exposes exact street addresses, finder contact before verification, or hidden clues
 */
export function EvidenceMap({
  foundItems,
  lostItems,
  cases,
  onTryFoundItem,
  onInspectCase,
  onVerifyCase,
}: EvidenceMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'found' | 'lost' | 'cases'>('all');
  const [showRadius, setShowRadius] = useState(true);

  const pins = useMemo<MapPinItem[]>(() => {
    const out: MapPinItem[] = [];
    const seenFoundIds: Record<string, boolean> = {};
    const seenLostIds: Record<string, boolean> = {};

    // 1. Add matched case pins + verified handover points first
    for (const dossier of cases) {
      const lostView = toPublicReportView(dossier.lostReport, dossier.status);
      const foundView = toPublicReportView(dossier.foundReport, dossier.status);
      const isVerified = canRevealContactInfo(dossier.status);

      const lostLat = roundCoordinate(lostView.location.lat);
      const lostLng = roundCoordinate(lostView.location.lng);
      const foundLat = roundCoordinate(foundView.location.lat);
      const foundLng = roundCoordinate(foundView.location.lng);

      seenLostIds[dossier.lostReport.id] = true;
      seenFoundIds[dossier.foundReport.id] = true;

      if (filterMode === 'all' || filterMode === 'lost' || filterMode === 'cases') {
        out.push({
          id: `case-lost-${dossier.id}`,
          pinType: 'lost',
          lat: lostLat,
          lng: lostLng,
          title: lostView.title,
          subtitle: `Lost by ${dossier.lostReport.contact.name} · ${dossier.caseNumber}`,
          placeName: lostView.location.name,
          category: lostView.category,
          statusLabel: `Match ${dossier.match.score}/100 · ${dossier.status.replace('_', ' ')}`,
          caseId: dossier.id,
          canVerify: dossier.status === 'CANDIDATES_FOUND' || dossier.status === 'VERIFYING',
        });
      }

      if (filterMode === 'all' || filterMode === 'found' || filterMode === 'cases') {
        // Apply tiny deterministic display jitter (+0.0007) when two rounded pins share exact coords
        const sameSpot = lostLat === foundLat && lostLng === foundLng;
        out.push({
          id: `case-found-${dossier.id}`,
          pinType: 'found',
          lat: sameSpot ? foundLat + 0.0008 : foundLat,
          lng: sameSpot ? foundLng + 0.0008 : foundLng,
          title: foundView.title,
          subtitle: foundView.contact
            ? `Found by ${foundView.contact.name} · ${dossier.caseNumber}`
            : `Finder sealed · ${dossier.caseNumber}`,
          placeName: foundView.location.name,
          category: foundView.category,
          statusLabel: `${foundView.hiddenDetailsCount} private clues sealed`,
          caseId: dossier.id,
          canVerify: dossier.status === 'CANDIDATES_FOUND' || dossier.status === 'VERIFYING',
        });
      }

      if (isVerified && dossier.handover && (filterMode === 'all' || filterMode === 'cases')) {
        out.push({
          id: `handover-${dossier.id}`,
          pinType: 'handover',
          lat: Number(((lostLat + foundLat) / 2).toFixed(4)),
          lng: Number(((lostLng + foundLng) / 2).toFixed(4)),
          title: dossier.handover.placeName,
          subtitle: `Verified Safe Handover · ${dossier.caseNumber}`,
          placeName: dossier.handover.areaHint,
          statusLabel: dossier.status === 'CLOSED' ? 'Handover completed' : 'Ready for daytime handover',
          windowLabel: dossier.handover.daytimeWindow,
          caseId: dossier.id,
        });
      }
    }

    // 2. Add remaining open found items
    if (filterMode === 'all' || filterMode === 'found') {
      foundItems.forEach((raw, idx) => {
        if (seenFoundIds[raw.id]) return;
        const pub = toPublicReportView(raw, null);
        const lat = roundCoordinate(pub.location.lat) + ((idx % 3) - 1) * 0.0012;
        const lng = roundCoordinate(pub.location.lng) + (Math.floor(idx / 3) - 0.5) * 0.0014;
        out.push({
          id: `found-${raw.id}`,
          pinType: 'found',
          lat,
          lng,
          title: pub.title,
          subtitle: `Found item · ${pub.category}`,
          placeName: pub.location.name,
          category: pub.category,
          statusLabel:
            raw.status === 'open'
              ? `Open · ${pub.hiddenDetailsCount} sealed clues`
              : `Status: ${raw.status}`,
          foundItemId: raw.status === 'open' ? raw.id : undefined,
        });
      });
    }

    // 3. Add remaining unmatched lost items
    if (filterMode === 'all' || filterMode === 'lost') {
      lostItems.forEach((raw) => {
        if (seenLostIds[raw.id]) return;
        const pub = toPublicReportView(raw, null);
        out.push({
          id: `lost-${raw.id}`,
          pinType: 'lost',
          lat: roundCoordinate(pub.location.lat),
          lng: roundCoordinate(pub.location.lng),
          title: pub.title,
          subtitle: `Lost by ${raw.contact.name}`,
          placeName: pub.location.name,
          category: pub.category,
          statusLabel: 'Awaiting opposite-side match',
        });
      });
    }

    return out;
  }, [cases, foundItems, lostItems, filterMode]);

  const threads = useMemo(() => {
    if (filterMode === 'found' || filterMode === 'lost') return [];
    return cases.map((dossier) => {
      const lostLat = roundCoordinate(dossier.lostReport.location.lat);
      const lostLng = roundCoordinate(dossier.lostReport.location.lng);
      let foundLat = roundCoordinate(dossier.foundReport.location.lat);
      let foundLng = roundCoordinate(dossier.foundReport.location.lng);
      if (lostLat === foundLat && lostLng === foundLng) {
        foundLat += 0.0008;
        foundLng += 0.0008;
      }
      return {
        id: dossier.id,
        lostLat,
        lostLng,
        foundLat,
        foundLng,
        verified: canRevealContactInfo(dossier.status),
      };
    });
  }, [cases, filterMode]);

  const threadKey = useMemo(
    () =>
      threads
        .map((t) => `${t.id}:${t.lostLat},${t.lostLng}->${t.foundLat},${t.foundLng}:${t.verified ? 1 : 0}`)
        .join('|'),
    [threads],
  );

  const focalPoint = useMemo(() => {
    const primaryLost = cases[0]?.lostReport ?? lostItems[0] ?? foundItems[0];
    if (!primaryLost) return HYDERABAD_CENTER;
    return {
      lat: roundCoordinate(primaryLost.location.lat),
      lng: roundCoordinate(primaryLost.location.lng),
    };
  }, [cases, lostItems, foundItems]);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) ?? null,
    [pins, selectedPinId],
  );

  return (
    <section
      id="evidence-map"
      aria-labelledby="evidence-map-heading"
      className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg overflow-hidden"
    >
      {/* Map Header & Controls */}
      <div className="p-5 sm:p-6 border-b border-[var(--ink-border)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 max-w-[66ch]">
          <p className="text-xs font-medium text-[var(--cyan)] inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Interactive Geospatial Pinboard · Privacy-Rounded (2 decimals)</span>
          </p>
          <h3 id="evidence-map-heading" className="font-display text-2xl font-semibold text-[var(--paper)]">
            Interactive Evidence Map
          </h3>
          <p className="text-xs sm:text-sm text-[var(--paper-muted)]">
            Explore lost pins (amber), found pins (cyan), red-thread match lines, verified handover
            venues (emerald), and the 5 km Haversine search ring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter evidence map pins"
            className="inline-flex rounded-md bg-[var(--ink)] border border-[var(--ink-border)] p-1 text-xs"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'cases', label: 'Matches' },
                { id: 'found', label: 'Found' },
                { id: 'lost', label: 'Lost' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilterMode(tab.id);
                  setSelectedPinId(null);
                }}
                aria-pressed={filterMode === tab.id}
                className={`min-h-[32px] px-2.5 py-1 rounded-xs font-medium transition-colors cursor-pointer ${
                  filterMode === tab.id
                    ? 'bg-[var(--amber)] text-[var(--ink)]'
                    : 'text-[var(--paper-muted)] hover:text-[var(--paper)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRadius((prev) => !prev)}
            aria-pressed={showRadius}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              showRadius
                ? 'border-[var(--cyan)]/60 bg-[var(--cyan)]/10 text-[var(--cyan)]'
                : 'border-[var(--ink-border)] bg-[var(--ink)] text-[var(--paper-muted)] hover:text-[var(--paper)]'
            }`}
          >
            <span>5 km Radius {showRadius ? 'On' : 'Off'}</span>
          </button>
        </div>
      </div>

      {/* Explicit-Height Google Maps Container (CF2) */}
      <div className="relative h-[420px] sm:h-[480px] w-full bg-[var(--ink)]">
        {apiKey ? (
          <APIProvider apiKey={apiKey} libraries={['marker']}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              colorScheme="DARK"
              defaultCenter={focalPoint}
              defaultZoom={13}
              gestureHandling="cooperative"
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={true}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
              onClick={() => setSelectedPinId(null)}
            >
              <EvidenceOverlays
                showRadius={showRadius}
                radiusCenterLat={focalPoint.lat}
                radiusCenterLng={focalPoint.lng}
                threadKey={threadKey}
                threads={threads}
              />

              {pins.map((pin) => {
                const bg =
                  pin.pinType === 'lost'
                    ? '#fbbf24'
                    : pin.pinType === 'handover'
                      ? '#4ade80'
                      : '#38bdf8';
                const glyph =
                  pin.pinType === 'lost' ? 'L' : pin.pinType === 'handover' ? 'H' : 'F';

                return (
                  <AdvancedMarker
                    key={pin.id}
                    position={{ lat: pin.lat, lng: pin.lng }}
                    title={`${pin.title} (${pin.placeName})`}
                    onClick={() => setSelectedPinId(pin.id)}
                  >
                    <Pin
                      background={bg}
                      borderColor="#071e1b"
                      glyphColor="#071e1b"
                      glyphText={glyph}
                      scale={selectedPinId === pin.id ? 1.25 : 1.05}
                    />
                  </AdvancedMarker>
                );
              })}

              {selectedPin && (
                <InfoWindow
                  position={{ lat: selectedPin.lat, lng: selectedPin.lng }}
                  onCloseClick={() => setSelectedPinId(null)}
                  maxWidth={290}
                >
                  <div className="p-1.5 text-[#090b10] space-y-2 max-w-[260px]">
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        {selectedPin.subtitle}
                      </p>
                      <h4 className="font-bold text-sm leading-snug text-slate-900">
                        {selectedPin.title}
                      </h4>
                      <p className="text-xs text-slate-700 flex items-start gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-600" aria-hidden="true" />
                        <span>{selectedPin.placeName}</span>
                      </p>
                    </div>

                    <div className="text-[11px] font-mono text-slate-600 border-t border-slate-200 pt-1.5 space-y-0.5">
                      <p>{selectedPin.statusLabel}</p>
                      <p>Approx. {formatRoundedCoords(selectedPin.lat, selectedPin.lng)}</p>
                      {selectedPin.windowLabel && (
                        <p className="font-sans font-medium text-emerald-700">
                          {selectedPin.windowLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedPin.foundItemId && (
                        <button
                          type="button"
                          onClick={() => {
                            onTryFoundItem(selectedPin.foundItemId!);
                            setSelectedPinId(null);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded bg-[#071e1b] text-[#fbbf24] hover:opacity-90 cursor-pointer"
                        >
                          Try Lost Match
                        </button>
                      )}
                      {selectedPin.caseId && (
                        <button
                          type="button"
                          onClick={() => {
                            onInspectCase(selectedPin.caseId!);
                            setSelectedPinId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-slate-800 text-white hover:opacity-90 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Forensic Compare
                        </button>
                      )}
                      {selectedPin.caseId && selectedPin.canVerify && (
                        <button
                          type="button"
                          onClick={(e) => {
                            onVerifyCase(selectedPin.caseId!, e.currentTarget);
                            setSelectedPinId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verify
                        </button>
                      )}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2 text-sm text-[var(--paper-muted)]">
            <MapPin className="w-6 h-6 text-[var(--amber)]" aria-hidden="true" />
            <p className="font-medium text-[var(--paper)]">Google Maps API key not configured yet</p>
            <p className="max-w-md text-xs">
              Configure <code className="font-mono text-[var(--cyan)]">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
              to enable the interactive Google Evidence Map.
            </p>
          </div>
        )}
      </div>

      {/* Compact Legend Bar */}
      <div className="px-5 py-3 border-t border-[var(--ink-border)] bg-[var(--ink)]/70 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--paper-muted)]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--amber)]" aria-hidden="true" />
            <span>Lost Report (L)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--cyan)]" aria-hidden="true" />
            <span>Found Evidence (F)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-0.5 bg-[var(--red)]" aria-hidden="true" />
            <span>Active Match Thread</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--emerald)]" aria-hidden="true" />
            <span>Verified Handover (H)</span>
          </span>
        </div>
        <span className="font-mono tabular-nums">
          {pins.length} {pins.length === 1 ? 'pin' : 'pins'} · {threads.length}{' '}
          {threads.length === 1 ? 'thread' : 'threads'}
        </span>
      </div>
    </section>
  );
}
