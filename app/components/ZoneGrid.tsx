'use client';

import { Zone, ZONES } from '../lib/types';
import type { ZoneHitting } from '../lib/atbat';

const fmtAvg = (a: number) => a.toFixed(3).replace(/^0/, '');

// Frames a zone grid with vertical batter's box labels on each side.
function BatterBoxes({ children, small = false, fill = false }: { children: React.ReactNode; small?: boolean; fill?: boolean }) {
  const label = `${small ? 'text-[8px]' : 'text-[10px]'} font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap`;
  return (
    <div className={`flex items-stretch gap-1 ${fill ? 'w-full' : ''}`}>
      <span className={`${label} rotate-180 text-center`} style={{ writingMode: 'vertical-rl' }}>Left Batter Box</span>
      {children}
      <span className={`${label} text-center`} style={{ writingMode: 'vertical-rl' }}>Right Batter Box</span>
    </div>
  );
}

// Hitter heat map: green where they hit well, red where they don't (by AVG on at-bats ending in that zone).
export function ZoneHeatMap({ cells }: { cells: Record<Zone, ZoneHitting> }) {
  const color = (c: ZoneHitting) => {
    if (c.avg === null) return c.pitches > 0 ? 'rgb(243, 244, 246)' : 'white';
    // .000 → red, .250 → yellow, .500+ → green
    const t = Math.min(1, c.avg / 0.5);
    const hue = Math.round(t * 120);
    return `hsl(${hue}, 70%, ${80 - 15 * Math.min(1, c.ab / 5)}%)`;
  };
  return (
    <div>
      <BatterBoxes>
      <div className="grid grid-cols-3 gap-1 w-full max-w-xs border-2 border-gray-800 rounded p-1">
        {ZONES.map(z => {
          const c = cells[z];
          return (
            <div key={z} className="rounded p-1.5 text-center border border-gray-200" style={{ backgroundColor: color(c) }}>
              <div className="text-[10px] text-gray-600 leading-none font-semibold">{z}</div>
              <div className="text-lg font-bold text-gray-900 leading-tight">{c.avg !== null ? fmtAvg(c.avg) : '—'}</div>
              <div className="text-[10px] text-gray-700 leading-tight">{c.hits}-{c.ab} · {c.pitches}p</div>
              {c.whiffRate !== null && <div className="text-[10px] text-gray-700 leading-tight">{c.whiffRate}% whiff</div>}
            </div>
          );
        })}
      </div>
      </BatterBoxes>
      <div className="flex items-center gap-2 mt-1.5 text-[10px] text-gray-500 max-w-xs">
        <span>Cold</span>
        <div className="flex-1 h-2 rounded" style={{ background: 'linear-gradient(to right, hsl(0,70%,70%), hsl(60,70%,70%), hsl(120,70%,70%))' }} />
        <span>Hot</span>
      </div>
      <p className="text-[10px] text-gray-400 mt-0.5">AVG (hits-at bats) on at-bats ending in each zone. Catcher&apos;s view.</p>
    </div>
  );
}

// Tap pad in ZONES order (5 MH 6 / 3 MM 4 / 1 ML 2), catcher's view.
// `compact` = charting-screen size: tall boxes that stretch to fill whatever width the parent gives.
export function ZonePicker({ value, onChange, compact = false }: { value: Zone | null; onChange: (z: Zone) => void; compact?: boolean }) {
  return (
    <BatterBoxes small fill={compact}>
      <div className={`grid grid-cols-3 gap-1 border-2 border-gray-800 rounded p-1 bg-gray-50 ${compact ? 'flex-1 min-w-0' : 'w-28'}`}>
        {ZONES.map(z => (
          <button
            key={z}
            onClick={() => onChange(z)}
            aria-label={`Zone ${z}`}
            className={`${compact ? 'h-12 md:h-20' : 'h-10'} rounded transition-colors ${
              value === z ? 'bg-blue-600' : 'bg-white hover:bg-gray-200 border border-gray-200'
            }`}
          />
        ))}
      </div>
    </BatterBoxes>
  );
}

export interface ZoneCell {
  count: number;
  strikeRate: number;
  hits: number;
  correctRate: number;
}

// Read-only map: shading by share of pitches thrown to each zone.
export function ZoneMap({ cells, total }: { cells: Record<Zone, ZoneCell>; total: number }) {
  const max = Math.max(1, ...ZONES.map(z => cells[z].count));
  return (
    <BatterBoxes>
    <div className="grid grid-cols-3 gap-1 w-full max-w-xs border-2 border-gray-800 rounded p-1">
      {ZONES.map(z => {
        const c = cells[z];
        const alpha = c.count === 0 ? 0 : 0.12 + 0.6 * (c.count / max);
        return (
          <div
            key={z}
            className="rounded p-1.5 text-center border border-gray-200"
            style={{ backgroundColor: `rgba(37, 99, 235, ${alpha})` }}
          >
            <div className="text-[10px] text-gray-500 leading-none font-semibold">{z}</div>
            <div className="text-lg font-bold text-gray-900 leading-tight">{c.count}</div>
            <div className="text-[10px] text-gray-700 leading-tight">
              {total > 0 ? Math.round((c.count / total) * 100) : 0}% of pitches
            </div>
            {c.count > 0 && (
              <div className="text-[10px] text-gray-700 leading-tight">
                {c.strikeRate}% K · {c.correctRate}% ✓{c.hits > 0 ? ` · ${c.hits}H` : ''}
              </div>
            )}
          </div>
        );
      })}
    </div>
    </BatterBoxes>
  );
}
