'use client';

import { useEffect, useState } from 'react';
import { isDemo } from '../lib/demo';

export default function DemoBanner() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDemo(isDemo()), 0);
    return () => clearTimeout(t);
  }, []);
  if (!demo) return null;
  return (
    <div className="bg-amber-400 text-amber-950 text-xs font-semibold text-center py-1 px-2">
      DEMO DATA. Nothing is saved.{' '}
      {/* Full reload on purpose: clears the in-memory demo data */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/?demo=off" className="underline">Exit demo</a>
    </div>
  );
}
