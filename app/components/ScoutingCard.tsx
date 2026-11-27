'use client';

import { useMemo, useState } from 'react';
import { Pitch, zoneTag } from '../lib/types';
import { Walked, PaResult } from '../lib/atbat';

interface AtBat {
  gameLabel: string;
  current: boolean;
  pitches: Walked<Pitch>[];
  result: PaResult | null;
}

const resultLabel: Record<PaResult, string> = { k: 'K', out: 'Out', hit: 'HIT', bb: 'BB', hbp: 'HBP' };
const kindShort: Record<string, string> = { ball: 'B', called: 'CS', swinging: 'SW', foul: 'F', hit: 'H', out: 'Out', k: 'K', hbp: 'HBP' };

const pitchTag = (p: Pitch) => `${p.pitchType}${p.zone ? ` ${zoneTag(p.zone)}` : ''}`;

// Group "V3 Z7" style tags with counts: "V3 Z7 ×2, D1 Z8"
function tally(tags: string[]): { tag: string; n: number }[] {
  const m = new Map<string, number>();
  for (const t of tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n);
}

function Chips({ items, tone }: { items: { tag: string; n: number }[]; tone: string }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map(({ tag, n }) => (
        <span key={tag} className={`px-1.5 py-0.5 rounded text-xs font-semibold ${tone}`}>
          {tag}{n > 1 ? ` ×${n}` : ''}
        </span>
      ))}
    </div>
  );
}

// History of the current opponent hitter vs our pitchers: what got her out, what she hit.
// `walked` must be the batter's pitches only, already annotated with count/PA results per game.
export default function ScoutingCard({ walked, gameLabelOf, currentSessionId }: {
  walked: Walked<Pitch>[];
  gameLabelOf: (sessionId: string) => string;
  currentSessionId: string;
}) {
  const [open, setOpen] = useState(false);
  const [showAtBats, setShowAtBats] = useState(false);

  const { atBats, outs, whiffs, hits } = useMemo(() => {
    const atBats: AtBat[] = [];
    let cur: AtBat | null = null;
    for (const w of walked) {
      const sid = w.pitch.sessionId;
      if (!cur || cur.result !== null || cur.pitches[0].pitch.sessionId !== sid) {
        cur = { gameLabel: gameLabelOf(sid), current: sid === currentSessionId, pitches: [], result: null };
        atBats.push(cur);
      }
      cur.pitches.push(w);
      if (w.ended) cur.result = w.ended;
    }
    const ending = walked.filter(w => w.ended);
    return {
      atBats,
      outs: tally(ending.filter(w => w.ended === 'out' || w.ended === 'k').map(w => pitchTag(w.pitch))),
      whiffs: tally(walked.filter(w => w.kind === 'swinging' && !w.ended).map(w => pitchTag(w.pitch))),
      hits: tally(ending.filter(w => w.ended === 'hit').map(w => pitchTag(w.pitch))),
    };
  }, [walked, gameLabelOf, currentSessionId]);

  const finished = atBats.filter(ab => ab.result !== null);
  if (finished.length === 0 && whiffs.length === 0) {
    return <p className="text-[11px] text-gray-400 mb-1.5 px-1">No history vs this hitter yet.</p>;
  }

  const line = finished.map(ab => resultLabel[ab.result!]).join(', ');

  // Collapsed: one line so the record buttons stay on screen. Tap to open.
  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full mb-1.5 flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 overflow-hidden whitespace-nowrap"
      >
        <span className="text-[11px] font-bold text-amber-900 shrink-0">
          {finished.length} AB · {finished.filter(ab => ab.result === 'hit').length} H
        </span>
        <span className="flex-1 min-w-0 flex gap-1 overflow-hidden">
          {hits.slice(0, 2).map(({ tag }) => (
            <span key={`h${tag}`} className="px-1 rounded text-[10px] font-semibold bg-red-600 text-white shrink-0">{tag}</span>
          ))}
          {outs.slice(0, 2).map(({ tag }) => (
            <span key={`o${tag}`} className="px-1 rounded text-[10px] font-semibold bg-green-600 text-white shrink-0">{tag}</span>
          ))}
        </span>
        <span className="pl-1 text-[11px] text-blue-700 shrink-0">more ▾</span>
      </button>
    );
  }

  return (
    <div className="mb-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
      <div className="flex items-center justify-between mb-1 gap-2">
        <span className="text-xs font-bold text-amber-900">Scouting: {finished.length} prior AB{finished.length === 1 ? '' : 's'}{line ? ` (${line})` : ''}</span>
        <div className="flex gap-3 shrink-0">
          <button onClick={() => setShowAtBats(v => !v)} className="text-xs text-blue-700">{showAtBats ? 'Hide pitches' : 'Pitch by pitch'}</button>
          <button onClick={() => setOpen(false)} className="text-xs text-blue-700">less ▴</button>
        </div>
      </div>

      {hits.length > 0 && (
        <div className="mb-1">
          <div className="text-[11px] font-semibold text-red-700">She hit (avoid):</div>
          <Chips items={hits} tone="bg-red-600 text-white" />
        </div>
      )}
      {outs.length > 0 && (
        <div className="mb-1">
          <div className="text-[11px] font-semibold text-green-800">Got her out with:</div>
          <Chips items={outs} tone="bg-green-600 text-white" />
        </div>
      )}
      {whiffs.length > 0 && (
        <div className="mb-1">
          <div className="text-[11px] font-semibold text-orange-800">Swung through:</div>
          <Chips items={whiffs} tone="bg-orange-100 text-orange-800" />
        </div>
      )}

      {showAtBats && (
        <div className="mt-1.5 space-y-1">
          {atBats.map((ab, i) => (
            <div key={i} className="text-[11px] bg-white rounded px-1.5 py-1">
              <span className="text-gray-500">{ab.current ? 'This game' : ab.gameLabel}: </span>
              {ab.pitches.map((w, j) => (
                <span key={j} className="mr-1.5 whitespace-nowrap">
                  {pitchTag(w.pitch)} <span className="text-gray-500">{kindShort[w.kind]}</span>
                </span>
              ))}
              <span className={`font-bold ${ab.result === 'hit' ? 'text-red-700' : ab.result ? 'text-green-700' : 'text-gray-400'}`}>
                → {ab.result ? resultLabel[ab.result] : 'in progress'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
