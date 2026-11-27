'use client';

import { useState, useMemo } from 'react';
import { useFirestoreCollection } from '../hooks/useFirestore';
import { BattingPitch, LineupSpot, OppPitchType, BatOutcome, ContactType, Zone, OPP_PITCH_TYPES, BAT_OUTCOMES, CONTACT_TYPES } from '../lib/types';
import { ZonePicker } from './ZoneGrid';
import { walkPitches, kindOfBattingPitch, nextSpot, batterFields, batterUpdate, spotLabel, step, byTime, hitterLines } from '../lib/atbat';
import BatterBar, { BatterPicker } from './BatterBar';

interface Props {
  sessionId: string;
  inning: number;
  lineup: LineupSpot[];
  canEdit: boolean;
  isAuthenticated: boolean;
  isArchived: boolean;
  onEditLineup: () => void;
}

export default function BattingPanel({ sessionId, inning, lineup, canEdit, isAuthenticated, isArchived, onEditLineup }: Props) {
  const { data, add, remove, update } = useFirestoreCollection<BattingPitch>('battingPitches', {
    whereField: 'sessionId',
    whereValue: sessionId,
  });
  const pitches = useMemo(() => [...data].sort(byTime), [data]);
  const { walked, count } = useMemo(() => walkPitches(pitches, kindOfBattingPitch), [pitches]);

  const [manualSpot, setManualSpot] = useState<number | null>(null);
  const spot = manualSpot ?? nextSpot(walked, lineup.length);

  // Their pitcher carries over from the last pitch charted until someone edits it
  const [editedOppPitcher, setOppPitcher] = useState<string | null>(null);
  const oppPitcher = editedOppPitcher ?? pitches[pitches.length - 1]?.oppPitcher ?? '';
  const [pitchType, setPitchType] = useState<OppPitchType | null>(null);
  const [outcome, setOutcome] = useState<BatOutcome | null>(null);
  const [contact, setContact] = useState<ContactType | null>(null);
  const [zone, setZone] = useState<Zone | null>(null);
  const [picking, setPicking] = useState<'current' | string | null>(null); // 'current' or a pitch id to re-assign

  const inningPitches = useMemo(() => walked.filter(w => w.pitch.inning === inning), [walked, inning]);
  const gameLines = useMemo(() => hitterLines(walked), [walked]);

  const isContact = outcome === 'hit' || outcome === 'out';
  const needsZone = outcome !== 'hbp';
  const canRecord = canEdit && outcome !== null && (!needsZone || zone !== null);

  const handleRecord = async () => {
    if (!canRecord) return;
    await add({
      sessionId,
      inning,
      outcome: outcome!,
      timestamp: new Date(),
      ...(oppPitcher.trim() ? { oppPitcher: oppPitcher.trim() } : {}),
      ...(pitchType ? { pitchType } : {}),
      ...(isContact && contact ? { contact } : {}),
      ...(needsZone && zone ? { zone } : {}),
      ...batterFields(lineup, spot),
    } as Omit<BattingPitch, 'id'>);
    setManualSpot(null);
    setZone(null);
    setPitchType(null);
    setOutcome(null);
    setContact(null);
  };

  const handleUndo = async () => {
    const last = pitches[pitches.length - 1];
    if (canEdit && last) {
      await remove(last.id);
      setManualSpot(null);
    }
  };

  const preview = outcome ? step(count, outcome === 'swing-miss' ? 'swinging' : outcome === 'called-strike' ? 'called' : outcome) : null;
  const endLabel: Record<string, string> = { k: 'Strikeout', bb: 'Walk', hbp: 'HBP', hit: 'Hit', out: 'Out' };

  return (
    <>
      <div className="bg-white rounded-lg shadow p-2.5 mb-2">
        <BatterBar
          lineup={lineup}
          spot={spot}
          count={count}
          canEdit={canEdit}
          onChangeBatter={() => setPicking('current')}
          onEditLineup={onEditLineup}
        />

        <div className="mb-2">
          <label className="text-xs text-gray-500 mb-1 block">Their pitcher</label>
          <input
            value={oppPitcher}
            onChange={e => setOppPitcher(e.target.value)}
            placeholder="Name or # (optional)"
            disabled={!canEdit}
            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm text-gray-900"
          />
        </div>

        <div className="mb-2">
          <label className="text-xs text-gray-500 mb-1 block">Pitch type (optional)</label>
          <div className="grid grid-cols-6 gap-1">
            {OPP_PITCH_TYPES.map(pt => (
              <button
                key={pt.value}
                onClick={() => setPitchType(pitchType === pt.value ? null : pt.value)}
                className={`py-1.5 rounded-lg text-xs font-medium ${pitchType === pt.value ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-2 flex gap-3 items-start">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Zone {needsZone ? '' : '(n/a)'}</label>
            <ZonePicker value={zone} onChange={setZone} />
          </div>
          <p className="text-[11px] text-gray-400 pt-5 leading-snug">Catcher&apos;s view.<br />1-3 high, 7-9 low.<br />Pick the closest zone.</p>
        </div>

        <div className="mb-2">
          <label className="text-xs text-gray-500 mb-1 block">What the hitter did</label>
          <div className="grid grid-cols-2 gap-1">
            {BAT_OUTCOMES.map(o => (
              <button
                key={o.value}
                onClick={() => { setOutcome(o.value); if (o.value !== 'hit' && o.value !== 'out') setContact(null); }}
                className={`py-2.5 rounded-lg text-sm font-medium ${outcome === o.value ? `${o.color} text-white` : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {isContact && (
          <div className="mb-2">
            <label className="text-xs text-gray-500 mb-1 block">Contact (optional)</label>
            <div className="grid grid-cols-4 gap-1">
              {CONTACT_TYPES.map(c => (
                <button
                  key={c.value}
                  onClick={() => setContact(contact === c.value ? null : c.value)}
                  className={`py-1.5 rounded-lg text-xs font-medium ${contact === c.value ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {preview?.ended && (
          <p className="text-xs text-gray-600 mb-2">Ends the at-bat: <span className="font-semibold">{endLabel[preview.ended]}</span>, next batter comes up.</p>
        )}

        <div className="flex gap-2">
          <button
            onClick={handleRecord}
            disabled={!canRecord}
            className={`flex-1 py-3 rounded-lg font-bold text-base ${canRecord ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}
          >
            {isArchived ? 'Archived (view only)' : isAuthenticated ? 'Record Pitch' : 'Login to Record'}
          </button>
          <button
            onClick={handleUndo}
            disabled={!canEdit || pitches.length === 0}
            className="px-4 py-3 rounded-lg font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50 text-sm"
          >
            Undo
          </button>
        </div>
      </div>

      {/* Recent pitches */}
      <div className="bg-white rounded-lg shadow p-2.5 mb-2">
        <h2 className="text-xs font-medium text-gray-700 mb-1.5">Our At-Bats â€” Inning {inning}</h2>
        {inningPitches.length === 0 ? (
          <p className="text-gray-400 text-xs">No pitches this inning</p>
        ) : (
          <div className="space-y-1">
            {inningPitches.slice(-6).reverse().map(({ pitch, countBefore, ended }) => {
              const o = BAT_OUTCOMES.find(x => x.value === pitch.outcome);
              return (
                <div key={pitch.id} className="flex items-center justify-between text-xs bg-gray-50 rounded px-2 py-1 gap-2">
                  <button
                    onClick={() => canEdit && lineup.length > 0 && setPicking(pitch.id)}
                    className={`truncate text-left font-medium ${canEdit ? 'text-blue-700' : 'text-gray-800'}`}
                    title={canEdit ? 'Tap to change batter' : undefined}
                  >
                    {spotLabel(pitch)}
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-gray-400">{countBefore.balls}-{countBefore.strikes}</span>
                    {pitch.zone && <span className="text-gray-500">Z{pitch.zone}</span>}
                    {pitch.pitchType && <span className="text-gray-500">{OPP_PITCH_TYPES.find(p => p.value === pitch.pitchType)?.label}</span>}
                    <span className={`px-1.5 py-0.5 rounded text-white ${o?.color ?? 'bg-gray-500'}`}>{o?.short}</span>
                    {ended && <span className="px-1.5 py-0.5 rounded bg-gray-800 text-white">{endLabel[ended]}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Game hitter summary */}
      {gameLines.length > 0 && (
        <div className="bg-white rounded-lg shadow p-2.5">
          <h2 className="text-xs font-medium text-gray-700 mb-1.5">Our Hitters â€” This Game</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-gray-500">
                <th className="text-left py-1 px-1">Hitter</th>
                <th className="py-1 px-1">PA</th>
                <th className="py-1 px-1">H</th>
                <th className="py-1 px-1">K</th>
                <th className="py-1 px-1">BB</th>
                <th className="py-1 px-1">P</th>
                <th className="py-1 px-1">Whiff%</th>
                <th className="py-1 px-1">Take%</th>
              </tr></thead>
              <tbody>
                {gameLines.map(l => (
                  <tr key={l.key} className="border-b text-center">
                    <td className="text-left py-1 px-1 font-medium truncate max-w-[8rem]">{l.label}</td>
                    <td className="py-1 px-1">{l.pa}</td>
                    <td className="py-1 px-1">{l.hits}</td>
                    <td className="py-1 px-1">{l.k}</td>
                    <td className="py-1 px-1">{l.bb}</td>
                    <td className="py-1 px-1">{l.pitches}</td>
                    <td className="py-1 px-1">{l.swings > 0 ? `${l.whiffRate}%` : 'â€”'}</td>
                    <td className="py-1 px-1">{l.takeRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {picking && (
        <BatterPicker
          title={picking === 'current' ? 'Who is batting?' : 'Change batter on this pitch'}
          lineup={lineup}
          current={picking === 'current' ? spot : pitches.find(p => p.id === picking)?.lineupSpot}
          onPick={i => {
            if (picking === 'current') setManualSpot(i);
            else update(picking, batterUpdate(lineup, i) as unknown as Partial<BattingPitch>);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}
