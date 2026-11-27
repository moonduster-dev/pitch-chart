'use client';

import { LineupSpot } from '../lib/types';
import { Count, spotLabel } from '../lib/atbat';

export function BatterPicker({ title, lineup, current, onPick, onClose }: {
  title: string;
  lineup: LineupSpot[];
  current?: number;
  onPick: (spot: number) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-3" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-3 border-b border-gray-200 flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 px-2">✕</button>
        </div>
        <div className="p-2 space-y-1">
          {lineup.map((s, i) => (
            <button
              key={i}
              onClick={() => { onPick(i); onClose(); }}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm ${i === current ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-800 hover:bg-gray-100'}`}
            >
              <span className="font-bold mr-2">{i + 1}.</span>{spotLabel(s)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function BatterBar({ lineup, spot, count, canEdit, onChangeBatter, onEditLineup }: {
  lineup: LineupSpot[];
  spot: number;
  count: Count;
  canEdit: boolean;
  onChangeBatter: () => void;
  onEditLineup: () => void;
}) {
  const hasLineup = lineup.length > 0;
  return (
    <div className="flex items-center gap-2 mb-1.5 bg-gray-50 rounded-md px-2 py-1">
      <div className="flex-1 min-w-0 flex items-baseline gap-1.5">
        <span className="text-[10px] text-gray-500 shrink-0">AB</span>
        {hasLineup ? (
          <button onClick={onChangeBatter} disabled={!canEdit} className="text-sm font-bold text-gray-900 truncate text-left">
            {spot + 1}. {spotLabel(lineup[spot])}{canEdit && <span className="text-blue-600 font-normal text-[11px]"> change</span>}
          </button>
        ) : (
          <span className="text-sm text-gray-400">No lineup set</span>
        )}
      </div>
      <div className="flex items-baseline gap-1 shrink-0">
        <span className="text-[10px] text-gray-500">Count</span>
        <span className="text-base font-bold text-gray-900">{count.balls}-{count.strikes}</span>
      </div>
      {canEdit && (
        <button onClick={onEditLineup} className="px-2 py-1 bg-white border border-gray-300 text-gray-700 rounded-md text-[11px] font-medium shrink-0">
          {hasLineup ? 'Lineup/Sub' : 'Set Lineup'}
        </button>
      )}
    </div>
  );
}
