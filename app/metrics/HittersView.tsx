'use client';

import { useMemo, useState } from 'react';
import { Pitch, BattingPitch, Session } from '../lib/types';
import { walkByGame, kindOfPitch, kindOfBattingPitch, hitterLines, zoneHitting, batterKey, Walked, HitterLine } from '../lib/atbat';
import { ZoneHeatMap } from '../components/ZoneGrid';

function HitterTable({ lines, selected, onSelect }: { lines: HitterLine[]; selected: string; onSelect: (key: string) => void }) {
  if (lines.length === 0) return <p className="text-sm text-gray-400 py-1">No hitters charted yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b">
          <th className="text-left py-1.5 px-2">Hitter</th>
          <th className="text-center py-1.5 px-2">PA</th>
          <th className="text-center py-1.5 px-2">AVG</th>
          <th className="text-center py-1.5 px-2">H</th>
          <th className="text-center py-1.5 px-2">Outs</th>
          <th className="text-center py-1.5 px-2">K</th>
          <th className="text-center py-1.5 px-2">BB</th>
          <th className="text-center py-1.5 px-2">Pitches</th>
          <th className="text-center py-1.5 px-2">Swing %</th>
          <th className="text-center py-1.5 px-2">Whiff %</th>
          <th className="text-center py-1.5 px-2">Take %</th>
          <th className="text-center py-1.5 px-2">Called K taken</th>
        </tr></thead>
        <tbody>
          {lines.map(l => (
            <tr
              key={l.key}
              onClick={() => onSelect(l.key)}
              className={`border-b cursor-pointer ${selected === l.key ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
            >
              <td className="py-1.5 px-2 font-medium whitespace-nowrap">{l.label}</td>
              <td className="text-center py-1.5 px-2">{l.pa}</td>
              <td className="text-center py-1.5 px-2 font-medium">{l.avg}</td>
              <td className="text-center py-1.5 px-2">{l.hits}</td>
              <td className="text-center py-1.5 px-2">{l.outs}</td>
              <td className="text-center py-1.5 px-2">{l.k}</td>
              <td className="text-center py-1.5 px-2">{l.bb + l.hbp}</td>
              <td className="text-center py-1.5 px-2">{l.pitches}</td>
              <td className="text-center py-1.5 px-2">{l.swingRate}%</td>
              <td className="text-center py-1.5 px-2"><span className={l.whiffRate >= 30 ? 'text-orange-600 font-medium' : ''}>{l.swings > 0 ? `${l.whiffRate}%` : '—'}</span></td>
              <td className="text-center py-1.5 px-2">{l.takeRate}%</td>
              <td className="text-center py-1.5 px-2">{l.calledStrikes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HeatMapSection<T extends { batterName?: string; batterNumber?: string; zone?: Pitch['zone'] }>({ title, walked, lines }: {
  title: string;
  walked: Walked<T>[];
  lines: HitterLine[];
}) {
  const [selected, setSelected] = useState<string>('all');
  const subset = useMemo(
    () => (selected === 'all' ? walked : walked.filter(w => batterKey(w.pitch) === selected)),
    [walked, selected]
  );
  const cells = useMemo(() => zoneHitting(subset), [subset]);
  const zoned = subset.filter(w => w.pitch.zone).length;

  return (
    <div className="bg-white rounded-lg shadow p-4 mb-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-3">{title}</h2>
      <HitterTable lines={lines} selected={selected} onSelect={k => setSelected(selected === k ? 'all' : k)} />

      <div className="mt-4 flex flex-wrap gap-4 items-start">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-sm font-medium text-gray-700">Heat map:</span>
            <select
              value={selected}
              onChange={e => setSelected(e.target.value)}
              className="px-2 py-1 border border-gray-300 rounded-md text-sm text-gray-900 bg-white"
            >
              <option value="all">All hitters</option>
              {lines.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
            </select>
          </div>
          {zoned === 0
            ? <p className="text-sm text-gray-400">No zone data yet. Zones are recorded on pitches charted from now on.</p>
            : <ZoneHeatMap cells={cells} />}
        </div>
      </div>
      <p className="text-xs text-gray-400 mt-2">Tap a hitter in the table to see their heat map.</p>
    </div>
  );
}

export default function HittersView({ pitches, battingPitches, sessions }: {
  pitches: Pitch[];
  battingPitches: BattingPitch[];
  sessions: Session[];
}) {
  const ourWalked = useMemo(() => walkByGame(battingPitches, kindOfBattingPitch), [battingPitches]);
  const ourLines = useMemo(() => hitterLines(ourWalked), [ourWalked]);

  // Opponent hitters are tagged with their team so #7 on two teams isn't merged
  const opponentOf = useMemo(() => new Map(sessions.map(s => [s.id, s.opponent ?? 'Practice'])), [sessions]);
  const oppWalked = useMemo(
    () => walkByGame(pitches, kindOfPitch).map(w => {
      const team = opponentOf.get(w.pitch.sessionId) ?? '';
      const named = w.pitch.batterName || w.pitch.batterNumber;
      return named ? { ...w, pitch: { ...w.pitch, batterName: `${w.pitch.batterName ?? ''}${w.pitch.batterName ? ' ' : ''}(${team})`.trim() } } : w;
    }),
    [pitches, opponentOf]
  );
  const oppLines = useMemo(() => hitterLines(oppWalked), [oppWalked]);

  return (
    <>
      <HeatMapSection title="Our Hitters" walked={ourWalked} lines={ourLines} />
      <HeatMapSection title="Opponent Hitters (vs our pitchers)" walked={oppWalked} lines={oppLines} />
    </>
  );
}
