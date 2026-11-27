'use client';

// Shown in place of the Record row after tapping Undo, so a pitch is never deleted by one stray tap.
export default function UndoConfirm({ summary, onConfirm, onCancel }: {
  summary: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-lg border-2 border-red-300 bg-red-50 p-1">
      <div className="flex-1 min-w-0 px-1.5 text-xs md:text-sm text-red-900 leading-tight">
        <span className="font-semibold">Delete last pitch?</span>
        <span className="block truncate">{summary}</span>
      </div>
      <button onClick={onConfirm} className="px-3 md:px-5 py-3 md:py-4 rounded-md bg-red-600 text-white text-sm md:text-base font-bold active:bg-red-700">
        Delete
      </button>
      <button onClick={onCancel} className="px-3 md:px-5 py-3 md:py-4 rounded-md bg-white border border-gray-300 text-gray-700 text-sm md:text-base font-medium">
        Cancel
      </button>
    </div>
  );
}
