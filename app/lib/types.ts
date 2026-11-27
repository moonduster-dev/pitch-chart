export type Pitcher = 'Ashley' | 'Autumn';

export type PitchType =
  | 'C1' | 'C2' | 'C4' | 'CD'
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'CH'
  | 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'FH'
  | 'R3' | 'R4' | 'R5' | 'R6' | 'RH'
  | 'D1' | 'D2' | 'D3' | 'D4' | 'DD';

export type BallStrike = 'called-strike' | 'swinging-strike' | 'foul' | 'ball';

export type PitchResult = 'none' | 'bunt' | 'grounder' | 'flyball' | 'strikeout';

export interface Pitch {
  id: string;
  sessionId: string;
  pitcher: Pitcher;
  inning: number;
  pitchType: PitchType;
  correctPitch: boolean;
  ballOrStrike: BallStrike;
  result: PitchResult;
  isOut: boolean;
  timestamp: Date;
}

export interface Session {
  id: string;
  date: string;
  opponent?: string;
  season?: string;
  createdAt: Date;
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
  { value: 'flyball', label: 'Fly Ball' },
  { value: 'strikeout', label: 'Strikeout' },
];

export const BALL_STRIKE_OPTIONS: { value: BallStrike; label: string; short: string }[] = [
  { value: 'called-strike', label: 'Called Strike', short: 'CS' },
  { value: 'swinging-strike', label: 'Swinging Strike', short: 'SW' },
  { value: 'foul', label: 'Foul', short: 'F' },
  { value: 'ball', label: 'Ball', short: 'B' },
];
