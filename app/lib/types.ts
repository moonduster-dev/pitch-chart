export type Pitcher = 'Ashley' | 'Autumn';

export type PitchType =
  | 'fastball-in' | 'fastball-out'
  | 'changeup-in' | 'changeup-out'
  | 'rise' | 'drop' | 'curve';

export type PitchResult = 'none' | 'bunt' | 'grounder' | 'flyball' | 'strikeout';

export interface Pitch {
  id: string;
  sessionId: string;
  pitcher: Pitcher;
  inning: number;
  pitchType: PitchType;
  correctPitch: boolean;
  ballOrStrike: 'ball' | 'strike';
  result: PitchResult;
  isOut: boolean;
  timestamp: Date;
}

export interface Session {
  id: string;
  date: string;
  opponent?: string;
  createdAt: Date;
}

export const PITCH_TYPES: { value: PitchType; label: string }[] = [
  { value: 'fastball-in', label: 'Fastball In' },
  { value: 'fastball-out', label: 'Fastball Out' },
  { value: 'changeup-in', label: 'Changeup In' },
  { value: 'changeup-out', label: 'Changeup Out' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'curve', label: 'Curve' },
];

export const PITCHERS: Pitcher[] = ['Ashley', 'Autumn'];

export const RESULTS: { value: PitchResult; label: string }[] = [
  { value: 'none', label: 'No Contact' },
  { value: 'bunt', label: 'Bunt' },
  { value: 'grounder', label: 'Grounder' },
  { value: 'flyball', label: 'Fly Ball' },
  { value: 'strikeout', label: 'Strikeout' },
];
