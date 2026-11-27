'use client';

// Shown when Firestore rejects a read or a save, so problems don't fail silently.
export default function DbError({ error }: { error: Error | null }) {
  if (!error) return null;
  const code = (error as { code?: string }).code;
  return (
    <div className="mb-1.5 rounded-md border border-red-300 bg-red-50 px-2 py-1.5 text-xs text-red-800">
      <span className="font-semibold">Database problem{code ? ` (${code})` : ''}:</span> {error.message.split('\n')[0].slice(0, 200)}
    </div>
  );
}
