'use client';

import { useState, useMemo } from 'react';
import { useFirestoreCollection } from '../hooks/useFirestore';
import { BattingPitch, LineupSpot, OppPitchType, BatOutcome, ContactType, Zone, zoneTag, OPP_PITCH_TYPES, BAT_OUTCOMES, CONTACT_TYPES } from '../lib/types';

// What the pitch did, same choices as the pitching side. In Play is stored as outcome 'hit' or 'out'.
type BatChoice = 'ball' | 'called-strike' | 'swing-miss' | 'foul' | 'in-play' | 'hbp';
const BAT_CHOICES: { value: BatChoice; label: string; on: string }[] = [
  { value: 'ball', label: 'Ball', on: 'bg-sky-600 text-white' },
  { value: 'called-strike', label: 'Called Strike', on: 'bg-red-600 text-white' },
  { value: 'swing-miss', label: 'Swinging Strike', on: 'bg-orange-500 text-white' },
  { value: 'foul', label: 'Foul', on: 'bg-yellow-500 text-white' },
  { value: 'in-play', label: 'In Play', on: 'bg-purple-600 text-white' },
  { value: 'hbp', label: 'HBP', on: 'bg-gray-700 text-white' },
];
import { ZonePicker } from './ZoneGrid';
import { walkPitches, kindOfBattingPitch, nextSpot, batterFields, batterUpdate, spotLabel, step, byTime, hitterLines } from '../lib/atbat';
import BatterBar, { BatterPicker } from './BatterBar';
import UndoConfirm from './UndoConfirm';
import DbError from './DbError';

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
  const { data, add, remove, update, error } = useFirestoreCollection<BattingPitch>('battingPitches', {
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
  const [choice, setChoice] = useState<BatChoice | null>(null);
  const [contact, setContact] = useState<ContactType | null>(null); // in play only
  const [isOut, setIsOut] = useState<boolean | null>(null);        // in play only
  const [foulBunt, setFoulBunt] = useState(false);                  // foul with 2 strikes
  const [zone, setZone] = useState<Zone | null>(null);
  const [picking, setPicking] = useState<'current' | string | null>(null); // 'current' or a pitch id to re-assign

  const inningPitches = useMemo(() => walked.filter(w => w.pitch.inning === inning), [walked, inning]);
  const gameLines = useMemo(() => hitterLines(walked), [walked]);

  // Same rules as the pitching side: strikes 3 and ball 4 come from the count; a foul bunt with
  // 2 strikes is a strikeout; in play needs contact type + out/safe; HBP needs no zone.
  const twoStrikes = count.strikes === 2;
  const inPlay = choice === 'in-play';
  const foulBuntAllowed = choice === 'foul' && twoStrikes;
  const outcome: BatOutcome | null =
    choice === null ? null
    : inPlay ? (isOut === null ? null : isOut ? 'out' : 'hit')
    : choice;
  const needsZone = choice !== 'hbp';
  const inPlayIncomplete = inPlay && (contact === null || isOut === null);
  const canRecord = canEdit && outcome !== null && !inPlayIncomplete && (!needsZone || zone !== null);

  const choose = (value: BatChoice) => {
    setChoice(value);
    if (value !== 'in-play') { setContact(null); setIsOut(null); }
    if (value !== 'foul') setFoulBunt(false);
  };

  const handleRecord = async () => {
    if (!canRecord) return;
    await add({
      sessionId,
      inning,
      outcome: outcome!,
      timestamp: new Date(),
      ...(oppPitcher.trim() ? { oppPitcher: oppPitcher.trim() } : {}),
      ...(pitchType ? { pitchType } : {}),
      ...(inPlay && contact ? { contact } : {}),
      ...(foulBuntAllowed && foulBunt ? { foulBunt: true } : {}),
      ...(needsZone && zone ? { zone } : {}),
      ...batterFields(lineup, spot),
    } as Omit<BattingPitch, 'id'>);
    setManualSpot(null);
    setZone(null);
    setPitchType(null);
    setChoice(null);
    setContact(null);
    setIsOut(null);
    setFoulBunt(false);
  };

  // Undo asks first; the confirm is tied to the last pitch's id so it clears itself if that changes
  const last = pitches[pitches.length - 1];
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);
  const confirmingUndo = !!last && confirmUndoId === last.id;
  const undoSummary = last
    ? [
        spotLabel(last),
        last.pitchType ? OPP_PITCH_TYPES.find(p => p.value === last.pitchType)?.label : null,
        last.zone ? zoneTag(last.zone) : null,
        last.outcome === 'foul' && last.foulBunt ? 'Foul bunt (K)' : BAT_OUTCOMES.find(o => o.value === last.outcome)?.label,
      ].filter(Boolean).join(' · ')
    : '';
  const handleUndo = async () => {
    if (canEdit && last && confirmingUndo) {
      setConfirmUndoId(null);
      await remove(last.id);
      setManualSpot(null);
    }
  };

  const preview = outcome && !inPlayIncomplete
    ? step(count, kindOfBattingPitch({ outcome, ...(foulBuntAllowed && foulBunt ? { foulBunt: true } : {}) } as BattingPitch))
    : null;
  const endLabel: Record<string, string> = { k: 'Strikeout', bb: 'Walk', hbp: 'HBP', hit: 'Hit', out: 'Out' };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-3 lg:items-start">
      <div className="bg-white rounded-lg shadow p-2 mb-2">
        <DbError error={error} />
        <BatterBar
          lineup={lineup}
          spot={spot}
          count={count}
          canEdit={canEdit}
          onChangeBatter={() => setPicking('current')}
          onEditLineup={onEditLineup}
        />

        {/* Their pitcher + optional pitch type */}
        <div className="flex items-center gap-1 mb-1.5">
          <input
            value={oppPitcher}
            onChange={e => setOppPitcher(e.target.value)}
            placeholder="Their pitcher"
            disabled={!canEdit}
            className="w-24 shrink-0 border border-gray-300 rounded-md px-2 py-1 text-xs text-gray-900"
          />
          <div className="flex-1 grid grid-cols-6 gap-0.5">
            {OPP_PITCH_TYPES.map(pt => (
              <button
                key={pt.value}
                onClick={() => setPitchType(pitchType === pt.value ? null : pt.value)}
                className={`py-2 md:py-3 rounded-md text-[11px] md:text-sm font-medium ${pitchType === pt.value ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Zone + what the hitter did */}
        <div className="flex gap-2 items-start mb-1.5">
          <div className={`flex-[3] min-w-0 ${needsZone ? '' : 'opacity-30 pointer-events-none'}`}>
            <ZonePicker value={zone} onChange={setZone} compact />
          </div>
          <div className="flex-[4] grid grid-cols-2 gap-1">
            {BAT_CHOICES.map(o => (
              <button
                key={o.value}
                onClick={() => choose(o.value)}
                className={`py-2.5 md:py-4 rounded-md text-xs md:text-base font-medium leading-tight ${choice === o.value ? o.on : 'bg-gray-100 text-gray-700'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {/* In play: contact type + out/safe. With 2 strikes and a foul, Bunt becomes "Foul Bunt (K)". */}
        <div className="grid grid-cols-6 gap-1 mb-1.5">
          {CONTACT_TYPES.map(c => {
            const isFoulBunt = c.value === 'bunt' && foulBuntAllowed;
            const selected = inPlay ? contact === c.value : isFoulBunt && foulBunt;
            return (
              <button
                key={c.value}
                disabled={!inPlay && !isFoulBunt}
                onClick={() => (isFoulBunt ? setFoulBunt(v => !v) : setContact(c.value))}
                className={`py-2 md:py-3 rounded-md text-[11px] md:text-sm font-medium leading-tight ${selected ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-700'} disabled:opacity-30`}
              >
                {isFoulBunt ? 'Foul Bunt (K)' : c.label}
              </button>
            );
          })}
          <button
            disabled={!inPlay}
            onClick={() => setIsOut(true)}
            className={`py-2 md:py-3 rounded-md text-[11px] md:text-sm font-semibold ${inPlay && isOut === true ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-700'} disabled:opacity-30`}
          >
            Out
          </button>
          <button
            disabled={!inPlay}
            onClick={() => setIsOut(false)}
            className={`py-2 md:py-3 rounded-md text-[11px] md:text-sm font-semibold leading-tight ${inPlay && isOut === false ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700'} disabled:opacity-30`}
          >
            Safe/ Hit
          </button>
        </div>

        {confirmingUndo ? (
          <UndoConfirm summary={undoSummary} onConfirm={handleUndo} onCancel={() => setConfirmUndoId(null)} />
        ) : (
        <div className="flex gap-1">
          <button
            onClick={handleRecord}
            disabled={!canRecord}
            className={`flex-1 py-3.5 md:py-5 rounded-lg font-bold text-lg md:text-2xl leading-tight ${canRecord ? 'bg-blue-600 text-white active:bg-blue-700' : 'bg-gray-300 text-gray-500'}`}
          >
            {isArchived ? 'Archived'
              : !isAuthenticated ? 'Login to Record'
              : inPlayIncomplete ? (contact === null ? 'Pick contact type' : 'Pick Out or Safe')
              : preview?.ended ? `Record · ${endLabel[preview.ended]}` : 'Record'}
          </button>
          <button
            onClick={() => last && setConfirmUndoId(last.id)}
            disabled={!canEdit || pitches.length === 0}
            className="px-3 md:px-6 rounded-lg font-medium bg-gray-200 text-gray-700 disabled:opacity-50 text-xs md:text-sm leading-tight"
          >
            Undo
            {pitches.length > 0 && (
              <span className="block text-[10px] md:text-xs text-gray-500 font-normal">
                {BAT_OUTCOMES.find(o => o.value === pitches[pitches.length - 1].outcome)?.short}
              </span>
            )}
          </button>
        </div>
        )}
      </div>

      {/* Right column on iPad landscape: recent pitches + this game's hitters */}
      <div>
      {/* Recent pitches */}
      <div className="bg-white rounded-lg shadow p-2.5 mb-2">
        <h2 className="text-xs font-medium text-gray-700 mb-1.5">Our At-Bats — Inning {inning}</h2>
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
                    {pitch.zone && <span className="text-gray-500">{zoneTag(pitch.zone)}</span>}
                    {pitch.pitchType && <span className="text-gray-500">{OPP_PITCH_TYPES.find(p => p.value === pitch.pitchType)?.label}</span>}
                    <span className={`px-1.5 py-0.5 rounded text-white ${o?.color ?? 'bg-gray-500'}`}>{o?.short}</span>
                    {ended && ended !== 'hit' && ended !== 'out' && ended !== 'hbp' && <span className="px-1.5 py-0.5 rounded bg-gray-800 text-white">{endLabel[ended]}</span>}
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
          <h2 className="text-xs font-medium text-gray-700 mb-1.5">Our Hitters — This Game</h2>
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
                    <td className="py-1 px-1">{l.swings > 0 ? `${l.whiffRate}%` : '—'}</td>
                    <td className="py-1 px-1">{l.takeRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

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
    </div>
  );
}
