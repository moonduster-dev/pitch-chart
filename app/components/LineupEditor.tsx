'use client';

import { useState } from 'react';
import { LineupSpot, Player } from '../lib/types';

interface Props {
  title: string;
  lineup: LineupSpot[];
  roster?: Player[];
  copyFrom?: { label: string; lineup: LineupSpot[] };
  onSave: (lineup: LineupSpot[]) => Promise<void> | void;
  onClose: () => void;
}

const emptySpot = (): LineupSpot => ({ name: '', number: '' });

export default function LineupEditor({ title, lineup, roster = [], copyFrom, onSave, onClose }: Props) {
  const [spots, setSpots] = useState<LineupSpot[]>(() =>
    lineup.length > 0 ? lineup.map(s => ({ name: s.name ?? '', number: s.number ?? '' })) : Array.from({ length: 9 }, emptySpot)
  );
  const [saving, setSaving] = useState(false);

  const setSpot = (i: number, patch: Partial<LineupSpot>) =>
    setSpots(prev => prev.map((s, j) => {
      if (j !== i) return s;
      const next = { ...s, ...patch };
      // Picking a roster name fills in the number if it's blank
      if (patch.name !== undefined && !next.number) {
        const match = roster.find(p => p.name.toLowerCase() === patch.name!.trim().toLowerCase());
        if (match?.number) next.number = match.number;
      }
      return next;
    }));

  const move = (i: number, dir: -1 | 1) =>
    setSpots(prev => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const handleSave = async () => {
    setSaving(true);
    const cleaned = spots
      .map(s => ({ name: s.name?.trim() ?? '', number: s.number?.trim() ?? '' }))
      .filter(s => s.name || s.number)
      .map(s => ({ ...(s.name ? { name: s.name } : {}), ...(s.number ? { number: s.number } : {}) }));
    try {
      await onSave(cleaned);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-3">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[90vh] flex flex-col">
        <div className="p-3 border-b border-gray-200">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <p className="text-xs text-gray-500">Edit a spot to sub. Pitches already charted keep the batter who was up.</p>
        </div>

        <div className="p-3 overflow-y-auto flex-1 space-y-1.5">
          {copyFrom && copyFrom.lineup.length > 0 && (
            <button
              onClick={() => setSpots(copyFrom.lineup.map(s => ({ name: s.name ?? '', number: s.number ?? '' })))}
              className="w-full mb-2 py-2 bg-blue-50 text-blue-700 rounded-lg text-sm font-medium hover:bg-blue-100"
            >
              Copy {copyFrom.label}
            </button>
          )}
          {spots.map((s, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <span className="w-5 text-right text-sm font-bold text-gray-500">{i + 1}</span>
              <input
                value={s.number ?? ''}
                onChange={e => setSpot(i, { number: e.target.value })}
                placeholder="#"
                inputMode="numeric"
                className="w-12 border border-gray-300 rounded-md px-2 py-1.5 text-gray-900 text-sm"
              />
              <input
                value={s.name ?? ''}
                onChange={e => setSpot(i, { name: e.target.value })}
                placeholder="Name"
                list={roster.length > 0 ? 'roster-names' : undefined}
                className="flex-1 min-w-0 border border-gray-300 rounded-md px-2 py-1.5 text-gray-900 text-sm"
              />
              <button onClick={() => move(i, -1)} className="w-7 h-8 text-gray-500 hover:text-gray-800" aria-label="Move up">▲</button>
              <button onClick={() => move(i, 1)} className="w-7 h-8 text-gray-500 hover:text-gray-800" aria-label="Move down">▼</button>
              <button onClick={() => setSpots(prev => prev.filter((_, j) => j !== i))} className="w-7 h-8 text-gray-400 hover:text-red-500" aria-label="Remove">✕</button>
            </div>
          ))}
          {roster.length > 0 && (
            <datalist id="roster-names">
              {roster.map(p => <option key={p.id} value={p.name} />)}
            </datalist>
          )}
          <button
            onClick={() => setSpots(prev => [...prev, emptySpot()])}
            className="w-full mt-1 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm hover:bg-gray-200"
          >
            + Add batter
          </button>
        </div>

        <div className="p-3 border-t border-gray-200 flex gap-2">
          <button onClick={onClose} className="flex-1 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="flex-1 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Lineup'}
          </button>
        </div>
      </div>
    </div>
  );
}
