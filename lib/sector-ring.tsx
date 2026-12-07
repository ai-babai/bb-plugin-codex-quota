import { useId } from "react";
import type { IndicatorStyle } from "./ring-choice";

export type RingSector = {
  key: string;
  /** Text colour class; the sector draws in currentColor. */
  tone: string;
  /** Quota left, 0 to 100, or null while unknown. */
  remaining: number | null;
  /** Time left until the reset, 0 to 100 of the period, or null when unknown. */
  timeLeft: number | null;
};

// Geometry in a 24-unit box. Sectors run clockwise from the top with a gap between them.
const radius = 9;
const width = 3.2;
const gapDegrees = 24;
// The band crosses the arc and stands slightly past both edges, like a ring on a finger.
const bandOverhang = 0.5;
const bandWidth = 1.35;
const bandClearance = 0.7;

function point(degrees: number, r = radius) {
  const angle = degrees * Math.PI / 180;
  return `${(12 + r * Math.sin(angle)).toFixed(3)} ${(12 - r * Math.cos(angle)).toFixed(3)}`;
}

function arc(from: number, to: number) {
  if (Math.abs(to - from) >= 359.9) {
    return `M${point(0)} A${radius} ${radius} 0 1 1 ${point(180)} A${radius} ${radius} 0 1 1 ${point(359.99)}`;
  }
  return `M${point(from)} A${radius} ${radius} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${point(to)}`;
}

const height = (degrees: number) => Math.cos(degrees * Math.PI / 180);

/**
 * Where each sector sits and which way it fills. Two limits split the ring into a left and a right
 * half; more go clockwise from the top. Every sector fills upward from its lower end, like liquid in
 * communicating vessels, so the levels compare by height instead of chasing each other around the ring.
 */
function layout(count: number) {
  const gap = count > 1 ? gapDegrees : 0;
  const share = 360 / count;
  const origin = count === 2 ? 180 : 0;
  return Array.from({ length: count }, (_, index) => {
    const start = origin + index * share + gap / 2;
    const end = start + share - gap;
    // Equal heights (a sector across the bottom) keep the clockwise direction.
    return height(end) < height(start) - 1e-6 ? { from: end, span: start - end } : { from: start, span: end - start };
  });
}

function bandPath(degrees: number) {
  return `M${point(degrees, radius - width / 2 - bandOverhang)}L${point(degrees, radius + width / 2 + bandOverhang)}`;
}

/** One sector per chosen limit: the arc is the quota left, the band across it the time left. */
function SectorRing({ sectors, size = 22, loading = false }: { sectors: readonly RingSector[]; size?: number; loading?: boolean }) {
  const maskId = `codex-quota-ring-${useId().replace(/:/g, "")}`;
  if (loading || sectors.length === 0) {
    return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="text-muted-foreground">
      <circle cx="12" cy="12" r={radius} fill="none" stroke="currentColor" strokeWidth={width} opacity="0.2" />
      {loading ? <circle cx="12" cy="12" r={radius} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round"
        pathLength="100" strokeDasharray="22 100" className="origin-center motion-safe:animate-spin" />
        : <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">?</text>}
    </svg>;
  }
  const places = layout(sectors.length);
  const placed = sectors.map((sector, index) => ({ ...sector, ...places[index] }));
  const bands = placed.filter(sector => sector.remaining !== null && sector.timeLeft !== null)
    .map(sector => ({ key: sector.key, tone: sector.tone, path: bandPath(sector.from + sector.span * sector.timeLeft! / 100) }));
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeLinecap="round" aria-hidden="true" overflow="visible">
    {/* Bands cut a clear gap into the arc, so they read on any background without a halo colour. */}
    <mask id={maskId} maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28">
      <rect x="-2" y="-2" width="28" height="28" fill="white" />
      {bands.map(band => <path key={band.key} d={band.path} stroke="black" strokeWidth={bandWidth + 2 * bandClearance} />)}
    </mask>
    <g mask={`url(#${maskId})`}>
      {placed.map(sector => <g key={sector.key} className={sector.remaining === null ? "text-muted-foreground" : sector.tone}>
        <path d={arc(sector.from, sector.from + sector.span)} stroke="currentColor" strokeWidth={width}
          strokeOpacity={sector.remaining === null ? 0.3 : 0.18} />
        {sector.remaining !== null && sector.remaining > 0 &&
          <path d={arc(sector.from, sector.from + sector.span * sector.remaining / 100)} stroke="currentColor" strokeWidth={width} />}
      </g>)}
    </g>
    {bands.map(band => <path key={band.key} d={band.path} className={band.tone} strokeWidth={bandWidth}
      style={{ stroke: "color-mix(in srgb, currentColor 55%, var(--color-foreground, var(--foreground, #1f1e1d)))" }} />)}
  </svg>;
}

/**
 * The same limits as upright columns: the fill rises from the bottom as the quota left, and the
 * band across each column marks the time left. Columns stand in the chosen order, left to right.
 */
function QuotaColumns({ sectors, size = 22 }: { sectors: readonly RingSector[]; size?: number }) {
  const ids = `codex-quota-columns-${useId().replace(/:/g, "")}`;
  const columnWidth = sectors.length <= 2 ? 5 : 4;
  const columnGap = 3;
  const top = 3.5;
  const bottom = 20.5;
  const tall = bottom - top;
  const total = sectors.length * columnWidth + (sectors.length - 1) * columnGap;
  const placed = sectors.map((sector, index) => ({ ...sector, x: 12 - total / 2 + index * (columnWidth + columnGap) }));
  const bands = placed.filter(sector => sector.remaining !== null && sector.timeLeft !== null).map(sector => {
    const y = (bottom - tall * sector.timeLeft! / 100).toFixed(3);
    return { key: sector.key, tone: sector.tone, path: `M${sector.x - bandOverhang - 0.4} ${y}H${sector.x + columnWidth + bandOverhang + 0.4}` };
  });
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" overflow="visible">
    <defs>
      {placed.map((sector, index) => <clipPath key={sector.key} id={`${ids}-${index}`}>
        <rect x={sector.x} y={top} width={columnWidth} height={tall} rx={1.6} />
      </clipPath>)}
    </defs>
    <mask id={`${ids}-mask`} maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28">
      <rect x="-2" y="-2" width="28" height="28" fill="white" />
      {bands.map(band => <path key={band.key} d={band.path} stroke="black" strokeWidth={bandWidth + 2 * bandClearance} strokeLinecap="round" />)}
    </mask>
    <g mask={`url(#${ids}-mask)`}>
      {placed.map((sector, index) => <g key={sector.key} clipPath={`url(#${ids}-${index})`}
        className={sector.remaining === null ? "text-muted-foreground" : sector.tone}>
        <rect x={sector.x} y={top} width={columnWidth} height={tall} fill="currentColor" fillOpacity={sector.remaining === null ? 0.3 : 0.18} />
        {sector.remaining !== null && sector.remaining > 0 &&
          <rect x={sector.x} y={bottom - tall * sector.remaining / 100} width={columnWidth} height={tall * sector.remaining / 100} fill="currentColor" />}
      </g>)}
    </g>
    {bands.map(band => <path key={band.key} d={band.path} className={band.tone} strokeWidth={bandWidth} strokeLinecap="round"
      style={{ stroke: "color-mix(in srgb, currentColor 55%, var(--color-foreground, var(--foreground, #1f1e1d)))" }} />)}
  </svg>;
}


export function QuotaIndicator({ style, sectors, size, loading }: {
  style: IndicatorStyle; sectors: readonly RingSector[]; size?: number; loading?: boolean;
}) {
  return style === "columns" && !loading && sectors.length > 0
    ? <QuotaColumns sectors={sectors} size={size} />
    : <SectorRing sectors={sectors} size={size} loading={loading} />;
}
