// Back up all games (sessions) and pitches from Firestore to JSON + CSV.
// Usage: node scripts/backup.mjs [outputDir]   (default: ~/Downloads)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs } from 'firebase/firestore';

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter(line => line.includes('=') && !line.startsWith('#'))
    .map(line => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()])
);

const app = initializeApp({
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
});
const db = getFirestore(app);

const toPlain = v =>
  v && typeof v.toDate === 'function' ? v.toDate().toISOString()
  : Array.isArray(v) ? v.map(toPlain)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPlain(x)]))
  : v;

const readAll = async name =>
  (await getDocs(collection(db, name))).docs.map(d => ({ id: d.id, ...toPlain(d.data()) }));

const [sessions, pitches] = await Promise.all([readAll('sessions'), readAll('pitches')]);

const outDir = process.argv[2] ?? join(homedir(), 'Downloads');
const stamp = new Date().toISOString().split('T')[0];
const base = join(outDir, `pitch-chart-backup-${stamp}`);

writeFileSync(`${base}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), sessions, pitches }, null, 2));

const sessionMap = new Map(sessions.map(s => [s.id, s]));
const csvCell = v => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
const header = ['Season', 'Date', 'Opponent', 'GameId', 'Pitcher', 'Inning', 'PitchType', 'Correct', 'BallStrike', 'Result', 'Out', 'Timestamp'];
const rows = pitches
  .map(p => {
    const s = sessionMap.get(p.sessionId);
    return [s?.season ?? '', s?.date ?? '', s ? (s.opponent ?? 'Practice') : '', p.sessionId ?? '', p.pitcher, p.inning,
      p.pitchType, p.correctPitch ? 'Yes' : 'No', p.ballOrStrike, p.result, p.isOut ? 'Yes' : 'No', p.timestamp ?? ''];
  })
  .sort((a, b) => String(a[11]).localeCompare(String(b[11])));
writeFileSync(`${base}.csv`, [header, ...rows].map(r => r.map(csvCell).join(',')).join('\n'));

const orphans = pitches.filter(p => !sessionMap.has(p.sessionId)).length;
console.log(`Sessions: ${sessions.length}  Pitches: ${pitches.length}  Pitches without a game: ${orphans}`);
console.log(`Dates: ${sessions.map(s => s.date).sort().join(', ')}`);
console.log(`Seasons tagged: ${[...new Set(sessions.map(s => s.season ?? '(none)'))].join(', ')}`);
console.log(`Wrote ${base}.json`);
console.log(`Wrote ${base}.csv`);
process.exit(0);
