import { deleteField } from 'firebase/firestore';
import { Pitch, BattingPitch, LineupSpot, Zone, ZONES, isContactResult } from './types';

// One pitch, reduced to what matters for the count and the hitter's line.
export type PitchKind = 'ball' | 'called' | 'swinging' | 'foul' | 'hit' | 'out' | 'hbp' | 'k';
export type PaResult = 'hit' | 'out' | 'k' | 'bb' | 'hbp';

export interface Count { balls: number; strikes: number }

export const kindOfPitch = (p: Pitch): PitchKind => {
  if (p.result === 'strikeout') return 'k';
  if (isContactResult(p.result)) return p.isOut ? 'out' : 'hit';
  if (p.ballOrStrike === 'hbp') return 'hbp';
  if (p.ballOrStrike === 'ball') return 'ball';
  if (p.ballOrStrike === 'called-strike') return 'called';
  if (p.ballOrStrike === 'swinging-strike') return 'swinging';
  return 'foul';
};

export const kindOfBattingPitch = (p: BattingPitch): PitchKind => {
  if (p.outcome === 'foul' && p.foulBunt) return 'k';
  switch (p.outcome) {
    case 'swing-miss': return 'swinging';
    case 'called-strike': return 'called';
    default: return p.outcome;
  }
};

// Advance the count by one pitch. Returns the new count and how the plate appearance ended, if it did.
export function step(count: Count, kind: PitchKind): { count: Count; ended: PaResult | null } {
  const { balls, strikes } = count;
  switch (kind) {
    case 'ball': return balls + 1 >= 4 ? { count, ended: 'bb' } : { count: { balls: balls + 1, strikes }, ended: null };
    case 'called':
    case 'swinging': return strikes + 1 >= 3 ? { count, ended: 'k' } : { count: { balls, strikes: strikes + 1 }, ended: null };
    case 'foul': return { count: { balls, strikes: Math.min(2, strikes + 1) }, ended: null };
    case 'k': return { count, ended: 'k' };
    default: return { count, ended: kind };
  }
}

export interface Walked<T> { pitch: T; kind: PitchKind; countBefore: Count; ended: PaResult | null }

// Walk a game's pitches (one side, in order) and annotate each with the count and any PA result.
export function walkPitches<T>(pitches: T[], kindOf: (p: T) => PitchKind): { walked: Walked<T>[]; count: Count } {
  let count: Count = { balls: 0, strikes: 0 };
  const walked = pitches.map(pitch => {
    const kind = kindOf(pitch);
    const r = step(count, kind);
    const w = { pitch, kind, countBefore: count, ended: r.ended };
    count = r.ended ? { balls: 0, strikes: 0 } : r.count;
    return w;
  });
  return { walked, count };
}

// Walk each game separately so counts never carry over between games.
export function walkByGame<T extends { sessionId: string; timestamp: unknown }>(items: T[], kindOf: (p: T) => PitchKind): Walked<T>[] {
  const games = new Map<string, T[]>();
  for (const p of items) games.set(p.sessionId, [...(games.get(p.sessionId) ?? []), p]);
  return [...games.values()].flatMap(g => walkPitches([...g].sort(byTime), kindOf).walked);
}

// ── Batters ────────────────────────────────────────────────────────────────
interface HasBatter { batterName?: string; batterNumber?: string }

export const batterKey = (b: HasBatter): string =>
  b.batterName || b.batterNumber ? `${(b.batterNumber ?? '').trim()}|${(b.batterName ?? '').trim().toLowerCase()}` : '';

export const spotLabel = (s: LineupSpot | HasBatter | undefined): string => {
  if (!s) return 'Unknown';
  const name = 'name' in s ? s.name : (s as HasBatter).batterName;
  const number = 'number' in s ? s.number : (s as HasBatter).batterNumber;
  if (name && number) return `#${number} ${name}`;
  if (number) return `#${number}`;
  return name || 'Unknown';
};

export const batterFields = (lineup: LineupSpot[] | undefined, spot: number) => {
  const s = lineup?.[spot];
  if (!s) return {};
  return {
    lineupSpot: spot,
    ...(s.name ? { batterName: s.name } : {}),
    ...(s.number ? { batterNumber: s.number } : {}),
  };
};

// Fields for re-assigning an already-recorded pitch to a different batter (clears stale name/number).
export const batterUpdate = (lineup: LineupSpot[], spot: number) => {
  const s = lineup[spot] ?? {};
  return {
    lineupSpot: spot,
    batterName: s.name ? s.name : deleteField(),
    batterNumber: s.number ? s.number : deleteField(),
  };
};

// Which lineup spot is up next, given the last pitch charted for that side.
export function nextSpot<T extends { lineupSpot?: number }>(walked: Walked<T>[], lineupLength: number): number {
  if (lineupLength === 0) return 0;
  const last = walked[walked.length - 1];
  if (!last || last.pitch.lineupSpot === undefined) return 0;
  const spot = last.pitch.lineupSpot % lineupLength;
  return last.ended ? (spot + 1) % lineupLength : spot;
}

// ── Hitter stat lines ──────────────────────────────────────────────────────
export interface HitterLine {
  key: string;
  label: string;
  pitches: number;
  pa: number;
  ab: number;
  hits: number;
  outs: number;
  k: number;
  bb: number;
  hbp: number;
  swings: number;
  whiffs: number;
  takes: number;
  calledStrikes: number;
  fouls: number;
  avg: string;
  swingRate: number;
  whiffRate: number;
  takeRate: number;
}

export function hitterLines<T extends HasBatter>(walked: Walked<T>[]): HitterLine[] {
  const lines = new Map<string, HitterLine>();
  for (const w of walked) {
    const key = batterKey(w.pitch);
    if (!key) continue;
    let l = lines.get(key);
    if (!l) {
      l = { key, label: spotLabel(w.pitch), pitches: 0, pa: 0, ab: 0, hits: 0, outs: 0, k: 0, bb: 0, hbp: 0, swings: 0, whiffs: 0, takes: 0, calledStrikes: 0, fouls: 0, avg: '—', swingRate: 0, whiffRate: 0, takeRate: 0 };
      lines.set(key, l);
    }
    l.pitches++;
    if (w.kind === 'swinging') { l.swings++; l.whiffs++; }
    if (w.kind === 'foul' || w.kind === 'hit' || w.kind === 'out') l.swings++;
    if (w.kind === 'foul') l.fouls++;
    if (w.kind === 'ball') l.takes++;
    if (w.kind === 'called') { l.takes++; l.calledStrikes++; }
    if (w.ended) {
      l.pa++;
      if (w.ended === 'hit') { l.hits++; l.ab++; }
      if (w.ended === 'out') { l.outs++; l.ab++; }
      if (w.ended === 'k') { l.k++; l.ab++; }
      if (w.ended === 'bb') l.bb++;
      if (w.ended === 'hbp') l.hbp++;
    }
  }
  return [...lines.values()].map(l => ({
    ...l,
    avg: l.ab > 0 ? (l.hits / l.ab).toFixed(3).replace(/^0/, '') : '—',
    swingRate: l.pitches > 0 ? Math.round((l.swings / l.pitches) * 100) : 0,
    whiffRate: l.swings > 0 ? Math.round((l.whiffs / l.swings) * 100) : 0,
    takeRate: l.pitches > 0 ? Math.round((l.takes / l.pitches) * 100) : 0,
  })).sort((a, b) => b.pa - a.pa || a.label.localeCompare(b.label));
}

// ── Zone hitting (heat map) ────────────────────────────────────────────────
export interface ZoneHitting {
  pitches: number;
  swings: number;
  whiffs: number;
  takes: number;
  hits: number;
  ab: number;       // at-bats that ended on a pitch in this zone (hit, out, K)
  avg: number | null;
  whiffRate: number | null;
}

export function zoneHitting<T extends { zone?: Zone }>(walked: Walked<T>[]): Record<Zone, ZoneHitting> {
  const cells = Object.fromEntries(ZONES.map(z => [z, { pitches: 0, swings: 0, whiffs: 0, takes: 0, hits: 0, ab: 0, avg: null, whiffRate: null }])) as unknown as Record<Zone, ZoneHitting>;
  for (const w of walked) {
    const z = w.pitch.zone;
    if (!z) continue;
    const c = cells[z];
    c.pitches++;
    if (w.kind === 'swinging') { c.swings++; c.whiffs++; }
    if (w.kind === 'foul' || w.kind === 'hit' || w.kind === 'out') c.swings++;
    if (w.kind === 'ball' || w.kind === 'called') c.takes++;
    if (w.ended === 'hit') { c.hits++; c.ab++; }
    if (w.ended === 'out' || w.ended === 'k') c.ab++;
  }
  for (const z of ZONES) {
    const c = cells[z];
    c.avg = c.ab > 0 ? c.hits / c.ab : null;
    c.whiffRate = c.swings > 0 ? Math.round((c.whiffs / c.swings) * 100) : null;
  }
  return cells;
}

// Firestore Timestamps and plain Dates (optimistic adds) both sort correctly.
export const timeOf = (t: unknown): number => {
  if (t && typeof (t as { toMillis?: () => number }).toMillis === 'function') return (t as { toMillis: () => number }).toMillis();
  if (t instanceof Date) return t.getTime();
  return 0;
};

export const byTime = <T extends { timestamp: unknown }>(a: T, b: T) => timeOf(a.timestamp) - timeOf(b.timestamp);
