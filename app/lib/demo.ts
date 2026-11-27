// Demo mode: open the app with ?demo to load made-up games that live only in memory.
// Nothing is read from or written to Firebase while demo mode is on. ?demo=off turns it off.
import { FieldValue } from 'firebase/firestore';
import { Pitch, BattingPitch, Session, Player, LineupSpot, Zone, ZONES, PITCH_TYPES, OPP_PITCH_TYPES, CURRENT_SEASON, PitchType, OppPitchType, BatOutcome, PitchResult } from './types';
import { step, PitchKind, Count } from './atbat';

export function isDemo(): boolean {
  if (typeof window === 'undefined') return false;
  const param = new URLSearchParams(window.location.search).get('demo');
  try {
    if (param === 'off') sessionStorage.removeItem('pitch-chart-demo');
    else if (param !== null) sessionStorage.setItem('pitch-chart-demo', '1');
    return sessionStorage.getItem('pitch-chart-demo') === '1';
  } catch {
    return param !== null && param !== 'off';
  }
}

// ── In-memory store ────────────────────────────────────────────────────────
type Doc = { id: string } & Record<string, unknown>;
let store: Record<string, Doc[]> | null = null;
const listeners = new Set<() => void>();
let nextId = 1;

const db = () => (store ??= generate());
const notify = () => listeners.forEach(fn => fn());

export const demoStore = {
  list: (name: string): Doc[] => [...(db()[name] ?? [])],
  add: (name: string, data: Record<string, unknown>): string => {
    const id = `demo-${nextId++}`;
    db()[name] = [...(db()[name] ?? []), { ...data, id }];
    notify();
    return id;
  },
  remove: (name: string, id: string) => {
    db()[name] = (db()[name] ?? []).filter(d => d.id !== id);
    notify();
  },
  update: (name: string, id: string, fields: Record<string, unknown>) => {
    db()[name] = (db()[name] ?? []).map(d => {
      if (d.id !== id) return d;
      const next: Doc = { ...d };
      for (const [k, v] of Object.entries(fields)) {
        if (v instanceof FieldValue) delete next[k]; // deleteField()
        else next[k] = v;
      }
      return next;
    });
    notify();
  },
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};

// ── Made-up data ───────────────────────────────────────────────────────────
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Profile { hot: number[]; cold: number[]; weak: string } // weak = pitch family letter (F, C, V, R, D) or opp type
type Hitter = LineupSpot & Profile;

const OUR_HITTERS: Hitter[] = [
  { number: '2', name: 'Ava Carter', hot: [4, 7], cold: [3], weak: 'CH' },
  { number: '5', name: 'Maddie Lee', hot: [5, 8], cold: [1, 2], weak: 'RS' },
  { number: '8', name: 'Sophia Ruiz', hot: [1, 4], cold: [9], weak: 'DP' },
  { number: '11', name: 'Kate Murphy', hot: [5, 6], cold: [7], weak: 'CV' },
  { number: '13', name: 'Emma Brooks', hot: [7, 8, 9], cold: [1, 2, 3], weak: 'RS' },
  { number: '17', name: 'Lily Chen', hot: [2, 5], cold: [6, 9], weak: 'CH' },
  { number: '21', name: 'Grace Kim', hot: [6, 9], cold: [4], weak: 'SC' },
  { number: '24', name: 'Nora Patel', hot: [3, 6], cold: [7, 8], weak: 'DP' },
  { number: '33', name: 'Ella Davis', hot: [8], cold: [1, 3], weak: 'CV' },
];

const OPPONENTS: Record<string, Hitter[]> = {
  Tigers: [
    { number: '1', name: 'Jordan Hayes', hot: [5, 6], cold: [7, 8], weak: 'D' },
    { number: '4', name: 'Riley Morgan', hot: [4, 7], cold: [3], weak: 'R' },
    { number: '7', name: 'Casey Bell', hot: [2, 5, 8], cold: [9], weak: 'C' },
    { number: '9', name: 'Taylor Reed', hot: [8, 9], cold: [1, 2], weak: 'R' },
    { number: '12', name: 'Morgan Price', hot: [1, 4], cold: [6, 9], weak: 'V' },
    { number: '15', name: 'Avery Stone', hot: [6], cold: [4, 7], weak: 'C' },
    { number: '18', name: 'Quinn Foster', hot: [5], cold: [1, 3, 7, 9], weak: 'D' },
    { number: '22', name: 'Harper Wells', hot: [7, 8], cold: [2], weak: 'F' },
    { number: '27', name: 'Blake Turner', hot: [3, 6], cold: [8], weak: 'V' },
  ],
  Lions: [
    { number: '3', name: 'Sam Ortiz', hot: [5], cold: [9], weak: 'C' },
    { number: '6', name: 'Drew Collins', hot: [4], cold: [3], weak: 'R' },
    { number: '10', name: 'Jamie Ward', hot: [8], cold: [2], weak: 'D' },
    { number: '14', name: 'Alex Rivera', hot: [6], cold: [7], weak: 'V' },
    { number: '19', name: 'Peyton Cruz', hot: [2], cold: [8], weak: 'C' },
    { number: '23', name: 'Rowan Hill', hot: [7], cold: [3], weak: 'R' },
    { number: '30', name: 'Skyler Ng', hot: [5, 8], cold: [1], weak: 'D' },
    { number: '41', name: 'Reese Adams', hot: [9], cold: [4], weak: 'F' },
    { number: '44', name: 'Kendall Fox', hot: [1], cold: [6], weak: 'V' },
  ],
  Hawks: [
    { number: '0', name: 'Charlie Park', hot: [6], cold: [1], weak: 'R' },
    { number: '2', name: 'Logan Shaw', hot: [5], cold: [7], weak: 'C' },
    { number: '8', name: 'Hayden Gray', hot: [4, 5], cold: [9], weak: 'D' },
    { number: '11', name: 'Parker Lane', hot: [8], cold: [3], weak: 'V' },
    { number: '16', name: 'Emerson Cole', hot: [2], cold: [7, 8], weak: 'R' },
    { number: '20', name: 'Finley Ross', hot: [7], cold: [2], weak: 'C' },
    { number: '25', name: 'Sage Bennett', hot: [9], cold: [1], weak: 'F' },
    { number: '28', name: 'River Hunt', hot: [3], cold: [7], weak: 'D' },
    { number: '35', name: 'Dakota Moss', hot: [5], cold: [4], weak: 'V' },
  ],
};

const strip = (h: Hitter): LineupSpot => ({ name: h.name, number: h.number });

function generate(): Record<string, Doc[]> {
  const r = mulberry32(2027);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(r() * arr.length)];
  const sessions: Doc[] = [];
  const pitches: Doc[] = [];
  const battingPitches: Doc[] = [];

  // What one pitch does to a hitter, given where it was and what it was
  const throwPitch = (h: Profile, zone: Zone, family: string): PitchKind => {
    const pos = ZONES.indexOf(zone) + 1; // 1-9 grid position, top-left to bottom-right
    const hot = h.hot.includes(pos), cold = h.cold.includes(pos), weak = family === h.weak;
    if (r() > 0.55) return r() < 0.45 ? 'ball' : 'called';
    if (r() < 0.16 + (weak ? 0.28 : 0) + (cold ? 0.14 : 0) - (hot ? 0.08 : 0)) return 'swinging';
    if (r() < 0.38) return 'foul';
    return r() < 0.28 + (hot ? 0.45 : 0) - (cold ? 0.24 : 0) - (weak ? 0.15 : 0) ? 'hit' : 'out';
  };

  const opponents = ['Tigers', 'Lions', 'Hawks', 'Tigers', 'Lions', 'Hawks', 'Tigers', 'Lions', 'Hawks', 'Lions', 'Hawks', 'Lions', 'Hawks', 'Tigers', 'Lions', 'Hawks'];
  const today = new Date();
  const dayMs = 86400000;

  opponents.forEach((opp, g) => {
    const date = new Date(today.getTime() - (opponents.length - g) * 3 * dayMs);
    const sessionId = `demo-game-${g}`;
    const oppHitters = OPPONENTS[opp];
    sessions.push({
      id: sessionId, date: date.toISOString().split('T')[0], opponent: opp, season: CURRENT_SEASON,
      ourLineup: OUR_HITTERS.map(strip), oppLineup: oppHitters.map(strip), createdAt: date,
    });
    let clock = date.getTime() + 17 * 3600000;
    const tick = () => new Date((clock += 20000));

    // One half-inning: pitch to hitters until 3 outs. `choose` picks the pitch type and its family
    // (what the hitter's weakness is matched against); `record` stores each pitch. Returns next spot.
    const halfInning = (
      hitters: Hitter[], startSpot: number,
      choose: () => { type: string; family: string },
      record: (h: Hitter, spot: number, type: string, zone: Zone, kind: PitchKind, ended: string | null) => void,
    ) => {
      let outs = 0, spot = startSpot;
      while (outs < 3) {
        const h = hitters[spot];
        let count: Count = { balls: 0, strikes: 0 };
        for (;;) {
          const { type, family } = choose();
          const zone = pick(ZONES);
          const kind = throwPitch(h, zone, family);
          const res = step(count, kind);
          record(h, spot, type, zone, kind, res.ended);
          if (res.ended) { if (res.ended === 'out' || res.ended === 'k') outs++; break; }
          count = res.count;
        }
        spot = (spot + 1) % hitters.length;
      }
      return spot;
    };

    let oppSpot = 0, ourSpot = 0;
    for (let inning = 1; inning <= 6; inning++) {
      // Top: our pitchers vs their hitters
      const pitcher = inning <= 4 ? 'Ashley' : 'Autumn';
      oppSpot = halfInning(oppHitters, oppSpot,
        () => { const t = pick(PITCH_TYPES).value as PitchType; return { type: t, family: t[0] }; },
        (h, spot, type, zone, kind, ended) => {
          const inPlay = kind === 'hit' || kind === 'out';
          const result: PitchResult = ended === 'k' ? 'strikeout' : inPlay ? pick(['grounder', 'grounder', 'linedrive', 'flyball', 'bunt'] as const) : 'none';
          pitches.push({
            id: `demo-p-${nextId++}`, sessionId, pitcher, inning, pitchType: type, zone,
            ...(() => { const x = r(); const execution = x < 0.7 ? 'right' : x < 0.88 ? 'wrong-zone' : 'wrong-pitch'; return { execution, correctPitch: execution === 'right' }; })(),
            ballOrStrike: kind === 'ball' ? 'ball' : kind === 'called' ? 'called-strike' : kind === 'swinging' ? 'swinging-strike' : inPlay ? 'in-play' : 'foul',
            result, isOut: ended === 'k' || kind === 'out',
            batterName: h.name, batterNumber: h.number, lineupSpot: spot, timestamp: tick(),
          });
        });

      // Bottom: our hitters vs their pitcher
      ourSpot = halfInning(OUR_HITTERS, ourSpot,
        () => { const t = pick(OPP_PITCH_TYPES).value as OppPitchType; return { type: t, family: t }; },
        (h, spot, type, zone, kind) => {
          const outcome: BatOutcome = kind === 'swinging' ? 'swing-miss' : kind === 'called' ? 'called-strike' : kind as BatOutcome;
          battingPitches.push({
            id: `demo-b-${nextId++}`, sessionId, inning, oppPitcher: `#${10 + g} ${opp} ace`, pitchType: type, zone, outcome,
            ...(kind === 'hit' || kind === 'out' ? { contact: pick(['grounder', 'linedrive', 'flyball'] as const) } : {}),
            batterName: h.name, batterNumber: h.number, lineupSpot: spot, timestamp: tick(),
          });
        });
    }
  });

  // Today's game vs the Tigers, lineups set, nothing charted yet
  sessions.push({
    id: 'demo-today', date: today.toISOString().split('T')[0], opponent: 'Tigers', season: CURRENT_SEASON,
    ourLineup: OUR_HITTERS.map(strip), oppLineup: OPPONENTS.Tigers.map(strip), createdAt: today,
  });

  const players: Doc[] = OUR_HITTERS.map((h, i) => ({ id: `demo-player-${i}`, name: h.name, number: h.number }));

  return {
    sessions: sessions as unknown as Doc[],
    pitches: pitches as unknown as Doc[],
    battingPitches: battingPitches as unknown as Doc[],
    players,
  };
}

// Typed helpers for pages that read collections directly
export const demoSessions = () => demoStore.list('sessions') as unknown as Session[];
export const demoPitches = () => demoStore.list('pitches') as unknown as Pitch[];
export const demoBattingPitches = () => demoStore.list('battingPitches') as unknown as BattingPitch[];
export const demoPlayers = () => demoStore.list('players') as unknown as Player[];
