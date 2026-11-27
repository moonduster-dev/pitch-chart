export type Pitcher = 'Ashley' | 'Autumn';

export type PitchType =
  | 'C1' | 'C2' | 'C4' | 'CD'
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'CH'
  | 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'FH'
  | 'R3' | 'R4' | 'R5' | 'R6' | 'RH'
  | 'D1' | 'D2' | 'D3' | 'D4' | 'DD';

export type Execution = 'right' | 'wrong-zone' | 'wrong-pitch';

export const EXECUTION_OPTIONS: { value: Execution; label: string; short: string; on: string; badge: string }[] = [
  { value: 'right', label: 'Right pitch, right zone', short: '✓', on: 'bg-green-600 text-white', badge: 'bg-green-100 text-green-700' },
  { value: 'wrong-zone', label: 'Right pitch, wrong zone', short: 'Zone', on: 'bg-amber-500 text-white', badge: 'bg-amber-100 text-amber-800' },
  { value: 'wrong-pitch', label: 'Wrong pitch', short: '✗', on: 'bg-red-600 text-white', badge: 'bg-red-100 text-red-700' },
];

// Older pitches only have correctPitch; treat "not correct" as unknown-which, shown as wrong pitch.
export const executionOf = (p: { correctPitch: boolean; execution?: Execution }): Execution =>
  p.execution ?? (p.correctPitch ? 'right' : 'wrong-pitch');

// What the pitch did. 'in-play' and 'hbp' were added later; older in-play pitches carry
// one of the first four plus a contact result, which is why result is checked first.
export type BallStrike = 'called-strike' | 'swinging-strike' | 'foul' | 'ball' | 'in-play' | 'hbp';

export type PitchResult = 'none' | 'bunt' | 'grounder' | 'linedrive' | 'flyball' | 'strikeout';

export type ContactResult = 'bunt' | 'grounder' | 'linedrive' | 'flyball';
export const isContactResult = (r: PitchResult): r is ContactResult =>
  r === 'bunt' || r === 'grounder' || r === 'linedrive' || r === 'flyball';

// Strike for strike-% purposes: anything but a ball or hit-by-pitch
export const isStrike = (b: BallStrike) => b !== 'ball' && b !== 'hbp';

export interface Pitch {
  id: string;
  sessionId: string;
  pitcher: Pitcher;
  inning: number;
  pitchType: PitchType;
  correctPitch: boolean; // right pitch AND right zone (kept for older pitches and existing stats)
  execution?: Execution;
  ballOrStrike: BallStrike;
  result: PitchResult;
  isOut: boolean;
  timestamp: Date;
  // Where the pitch crossed the plate (see Zone below)
  zone?: Zone;
  // Opponent hitter at the plate (snapshot, so later lineup subs don't rewrite history)
  batterName?: string;
  batterNumber?: string;
  lineupSpot?: number;
}

// Zones match the numbers in our pitch calls (F2 = fastball to zone 2). Catcher's view:
//    5 | MH | 6
//    3 | MM | 4
//    1 | ML | 2
export type Zone = '1' | '2' | '3' | '4' | '5' | '6' | 'ML' | 'MM' | 'MH';
// Grid order: top row left→right, then middle row, then bottom row
export const ZONES: Zone[] = ['5', 'MH', '6', '3', 'MM', '4', '1', 'ML', '2'];
// Short tag for lists: "Z2", "MH"
export const zoneTag = (z: Zone): string => (/^\d$/.test(z) ? `Z${z}` : z);

// A spot in a batting order. Name and number are both optional; at least one is set.
export interface LineupSpot {
  name?: string;
  number?: string;
}

export interface Session {
  id: string;
  date: string;
  opponent?: string;
  season?: string;
  ourLineup?: LineupSpot[];
  oppLineup?: LineupSpot[];
  createdAt: Date;
}

// Our roster, built up automatically from names entered in our lineup.
export interface Player {
  id: string;
  name: string;
  number?: string;
}

// ── Our hitters vs. the opponent's pitcher ─────────────────────────────────
export type OppPitchType = 'FB' | 'CH' | 'CV' | 'RS' | 'DP' | 'SC';

export const OPP_PITCH_TYPES: { value: OppPitchType; label: string }[] = [
  { value: 'FB', label: 'Fast' },
  { value: 'CH', label: 'Change' },
  { value: 'CV', label: 'Curve' },
  { value: 'RS', label: 'Rise' },
  { value: 'DP', label: 'Drop' },
  { value: 'SC', label: 'Screw' },
];

export type BatOutcome = 'swing-miss' | 'foul' | 'ball' | 'called-strike' | 'hit' | 'out' | 'hbp';

export const BAT_OUTCOMES: { value: BatOutcome; label: string; short: string; color: string }[] = [
  { value: 'swing-miss', label: 'Swing & Miss', short: 'Swinging', color: 'bg-orange-500' },
  { value: 'foul', label: 'Foul', short: 'Foul', color: 'bg-yellow-500' },
  { value: 'ball', label: 'Ball (took)', short: 'Ball', color: 'bg-sky-600' },
  { value: 'called-strike', label: 'Called Strike (took)', short: 'Called', color: 'bg-red-600' },
  { value: 'hit', label: 'Hit', short: 'Hit', color: 'bg-green-600' },
  { value: 'out', label: 'In Play Out', short: 'Out', color: 'bg-purple-600' },
  { value: 'hbp', label: 'Hit by Pitch', short: 'HBP', color: 'bg-gray-600' },
];

export type ContactType = 'grounder' | 'linedrive' | 'flyball' | 'bunt';

export const CONTACT_TYPES: { value: ContactType; label: string }[] = [
  { value: 'grounder', label: 'Grounder' },
  { value: 'linedrive', label: 'Line Drive' },
  { value: 'flyball', label: 'Fly Ball' },
  { value: 'bunt', label: 'Bunt' },
];

export interface BattingPitch {
  id: string;
  sessionId: string;
  inning: number;
  oppPitcher?: string;
  pitchType?: OppPitchType;
  outcome: BatOutcome;
  contact?: ContactType;
  foulBunt?: boolean; // foul bunt with 2 strikes = strikeout
  zone?: Zone;
  batterName?: string;
  batterNumber?: string;
  lineupSpot?: number;
  timestamp: Date;
}

// New games are tagged with CURRENT_SEASON. To start a new season, change it here.
// Games created before seasons existed have no tag and belong to LEGACY_SEASON.
export const CURRENT_SEASON = 'Spring 2027';
export const LEGACY_SEASON = 'Spring 2026';

export const seasonOf = (session: Session | undefined): string => session?.season ?? LEGACY_SEASON;

// All seasons that have games, plus the current one, newest first.
export const listSeasons = (sessions: Session[]): string[] =>
  [...new Set([CURRENT_SEASON, ...sessions.map(seasonOf)])].sort((a, b) => {
    const year = (s: string) => parseInt(s.match(/\d{4}/)?.[0] ?? '0', 10);
    return year(b) - year(a) || b.localeCompare(a);
  });

export const PITCH_TYPES: { value: PitchType; label: string }[] = [
  { value: 'C1', label: 'Changeup1' },
  { value: 'C2', label: 'Changeup2' },
  { value: 'C4', label: 'Changeup4' },
  { value: 'CD', label: 'Changeup' },
  { value: 'V1', label: 'Curveball1' },
  { value: 'V2', label: 'Curveball2' },
  { value: 'V3', label: 'Curveball3' },
  { value: 'V4', label: 'Curveball4' },
  { value: 'V5', label: 'Curveball5' },
  { value: 'V6', label: 'Curveball6' },
  { value: 'CH', label: 'Curveball' },
  { value: 'F1', label: 'Fastball1' },
  { value: 'F2', label: 'Fastball2' },
  { value: 'F3', label: 'Fastball3' },
  { value: 'F4', label: 'Fastball4' },
  { value: 'F5', label: 'Fastball5' },
  { value: 'F6', label: 'Fastball6' },
  { value: 'FH', label: 'Fastball' },
  { value: 'R3', label: 'Riseball3' },
  { value: 'R4', label: 'Riseball4' },
  { value: 'R5', label: 'Riseball5' },
  { value: 'R6', label: 'Riseball6' },
  { value: 'RH', label: 'Riseball' },
  { value: 'D1', label: 'Drop1' },
  { value: 'D2', label: 'Drop2' },
  { value: 'D3', label: 'Drop3' },
  { value: 'D4', label: 'Drop4' },
  { value: 'DD', label: 'Drop' },
];

export const PITCH_TYPE_GROUPS: { label: string; pitches: { value: PitchType; label: string }[] }[] = [
  { label: 'Changeup', pitches: [
    { value: 'C1', label: 'C1' },
    { value: 'C2', label: 'C2' },
    { value: 'C4', label: 'C4' },
    { value: 'CD', label: 'CD' },
  ]},
  { label: 'Curveball', pitches: [
    { value: 'V1', label: 'V1' },
    { value: 'V2', label: 'V2' },
    { value: 'V3', label: 'V3' },
    { value: 'V4', label: 'V4' },
    { value: 'V5', label: 'V5' },
    { value: 'V6', label: 'V6' },
    { value: 'CH', label: 'CH' },
  ]},
  { label: 'Fastball', pitches: [
    { value: 'F1', label: 'F1' },
    { value: 'F2', label: 'F2' },
    { value: 'F3', label: 'F3' },
    { value: 'F4', label: 'F4' },
    { value: 'F5', label: 'F5' },
    { value: 'F6', label: 'F6' },
    { value: 'FH', label: 'FH' },
  ]},
  { label: 'Riseball', pitches: [
    { value: 'R3', label: 'R3' },
    { value: 'R4', label: 'R4' },
    { value: 'R5', label: 'R5' },
    { value: 'R6', label: 'R6' },
    { value: 'RH', label: 'RH' },
  ]},
  { label: 'Drop', pitches: [
    { value: 'D1', label: 'D1' },
    { value: 'D2', label: 'D2' },
    { value: 'D3', label: 'D3' },
    { value: 'D4', label: 'D4' },
    { value: 'DD', label: 'DD' },
  ]},
];

export const PITCHERS: Pitcher[] = ['Ashley', 'Autumn'];

export const RESULTS: { value: PitchResult; label: string }[] = [
  { value: 'none', label: 'No Contact' },
  { value: 'bunt', label: 'Bunt' },
  { value: 'grounder', label: 'Grounder' },
  { value: 'linedrive', label: 'Line Drive' },
  { value: 'flyball', label: 'Fly Ball' },
  { value: 'strikeout', label: 'Strikeout' },
];

export const CONTACT_RESULTS: { value: ContactResult; label: string }[] = [
  { value: 'bunt', label: 'Bunt' },
  { value: 'grounder', label: 'Grounder' },
  { value: 'linedrive', label: 'Line Drive' },
  { value: 'flyball', label: 'Fly Ball' },
];

export const BALL_STRIKE_OPTIONS: { value: BallStrike; label: string; short: string; on: string }[] = [
  { value: 'ball', label: 'Ball', short: 'Ball', on: 'bg-yellow-500 text-white' },
  { value: 'called-strike', label: 'Called Strike', short: 'Called', on: 'bg-green-600 text-white' },
  { value: 'swinging-strike', label: 'Swinging Strike', short: 'Swinging', on: 'bg-green-600 text-white' },
  { value: 'foul', label: 'Foul', short: 'Foul', on: 'bg-green-600 text-white' },
  { value: 'in-play', label: 'In Play', short: 'In play', on: 'bg-purple-600 text-white' },
  { value: 'hbp', label: 'HBP', short: 'HBP', on: 'bg-gray-700 text-white' },
];
