'use client';

import { useState, useMemo, useEffect } from 'react';
import { collection, query, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Pitch, Session, BattingPitch, Pitcher, PitchType, Zone, ZONES, EXECUTION_OPTIONS, executionOf, PITCH_TYPES, PITCH_TYPE_GROUPS, PITCHERS, RESULTS, CURRENT_SEASON, seasonOf, listSeasons } from '../lib/types';
import { ZoneMap, ZoneCell } from '../components/ZoneGrid';
import HittersView from './HittersView';
import { isDemo, demoPitches, demoSessions, demoBattingPitches } from '../lib/demo';
import Link from 'next/link';

function zoneCells(pitchList: Pitch[]): { cells: Record<Zone, ZoneCell>; total: number } {
  const zoned = pitchList.filter(p => p.zone);
  const cells = Object.fromEntries(ZONES.map(z => {
    const inZone = zoned.filter(p => p.zone === z);
    const n = inZone.length;
    return [z, {
      count: n,
      strikeRate: n > 0 ? Math.round((inZone.filter(p => p.ballOrStrike !== 'ball').length / n) * 100) : 0,
      correctRate: n > 0 ? Math.round((inZone.filter(p => p.correctPitch).length / n) * 100) : 0,
      hits: inZone.filter(p => (p.result === 'bunt' || p.result === 'grounder' || p.result === 'flyball') && !p.isOut).length,
    }];
  })) as unknown as Record<Zone, ZoneCell>;
  return { cells, total: zoned.length };
}

interface PitchStats {
  total: number;
  strikes: number;
  calledStrikes: number;
  swingingStrikes: number;
  fouls: number;
  correct: number;
  contact: number;
  outs: number;
  strikeRate: number;
  calledStrikeRate: number;
  swingingStrikeRate: number;
  foulRate: number;
  whiffRate: number;
  executionRate: number;
  wrongZone: number;
  wrongZoneRate: number;
  outRate: number;
}

function buildPitchTypeStats(pitchList: Pitch[], calculateStats: (p: Pitch[]) => PitchStats): Record<PitchType, PitchStats> {
  const stats = {} as Record<PitchType, PitchStats>;
  PITCH_TYPES.forEach(pt => {
    stats[pt.value] = calculateStats(pitchList.filter(p => p.pitchType === pt.value));
  });
  return stats;
}

function PitchTypeTable({ stats }: { stats: Record<PitchType, PitchStats> }) {
  const rows = PITCH_TYPES.filter(pt => stats[pt.value].total > 0);
  if (rows.length === 0) return <p className="text-sm text-gray-400 py-1">No pitches recorded.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className="text-left py-1.5 px-2">Pitch</th>
            <th className="text-center py-1.5 px-2">Count</th>
            <th className="text-center py-1.5 px-2">Strike %</th>
            <th className="text-center py-1.5 px-2">Whiff %</th>
            <th className="text-center py-1.5 px-2">Correct %</th>
            <th className="text-center py-1.5 px-2">Wrong Zone %</th>
            <th className="text-center py-1.5 px-2">Contact</th>
            <th className="text-center py-1.5 px-2">Out %</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(pt => {
            const ps = stats[pt.value];
            return (
              <tr key={pt.value} className="border-b hover:bg-gray-50">
                <td className="py-1.5 px-2 font-medium">{pt.label}</td>
                <td className="text-center py-1.5 px-2">{ps.total}</td>
                <td className="text-center py-1.5 px-2">
                  <span className={ps.strikeRate >= 60 ? 'text-green-600 font-medium' : ''}>{ps.strikeRate}%</span>
                </td>
                <td className="text-center py-1.5 px-2">
                  <span className={ps.whiffRate >= 25 ? 'text-orange-600 font-medium' : ''}>{ps.whiffRate > 0 ? `${ps.whiffRate}%` : '—'}</span>
                </td>
                <td className="text-center py-1.5 px-2">
                  <span className={ps.executionRate >= 80 ? 'text-blue-600 font-medium' : ''}>{ps.executionRate}%</span>
                </td>
                <td className="text-center py-1.5 px-2">
                  <span className={ps.wrongZoneRate >= 25 ? 'text-amber-600 font-medium' : ''}>{ps.wrongZone > 0 ? `${ps.wrongZoneRate}%` : '—'}</span>
                </td>
                <td className="text-center py-1.5 px-2">{ps.contact}</td>
                <td className="text-center py-1.5 px-2">
                  <span className={ps.outRate >= 70 ? 'text-purple-600 font-medium' : ''}>{ps.outRate > 0 ? `${ps.outRate}%` : '—'}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function MetricsPage() {
  const [allPitches, setPitches] = useState<Pitch[]>([]);
  const [allSessions, setSessions] = useState<Session[]>([]);
  const [allBattingPitches, setBattingPitches] = useState<BattingPitch[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPitcher, setSelectedPitcher] = useState<Pitcher | 'all'>('all');
  const [view, setView] = useState<'season' | 'by-game' | 'hitters'>('season');
  const [selectedSeason, setSelectedSeason] = useState(CURRENT_SEASON);

  const seasons = useMemo(() => listSeasons(allSessions), [allSessions]);
  const sessions = useMemo(
    () => allSessions.filter(s => seasonOf(s) === selectedSeason),
    [allSessions, selectedSeason]
  );
  const pitches = useMemo(() => {
    const sessionMap = new Map(allSessions.map(s => [s.id, s]));
    return allPitches.filter(p => seasonOf(sessionMap.get(p.sessionId)) === selectedSeason);
  }, [allPitches, allSessions, selectedSeason]);
  const battingPitches = useMemo(() => {
    const ids = new Set(sessions.map(s => s.id));
    return allBattingPitches.filter(p => ids.has(p.sessionId));
  }, [allBattingPitches, sessions]);

  useEffect(() => {
    const fetchData = async () => {
      if (isDemo()) {
        setPitches(demoPitches());
        setSessions(demoSessions());
        setBattingPitches(demoBattingPitches());
        setLoading(false);
        return;
      }
      if (!db) { setLoading(false); return; }
      const [pitchSnap, sessionSnap, battingSnap] = await Promise.all([
        getDocs(query(collection(db, 'pitches'), orderBy('timestamp', 'desc'))),
        getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'))),
        getDocs(collection(db, 'battingPitches')),
      ]);
      setPitches(pitchSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Pitch[]);
      setSessions(sessionSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Session[]);
      setBattingPitches(battingSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BattingPitch[]);
      setLoading(false);
    };
    fetchData();
  }, []);

  const calculateStats = (pitchList: Pitch[]): PitchStats => {
    const total = pitchList.length;
    if (total === 0) return { total: 0, strikes: 0, calledStrikes: 0, swingingStrikes: 0, fouls: 0, correct: 0, contact: 0, outs: 0, strikeRate: 0, calledStrikeRate: 0, swingingStrikeRate: 0, foulRate: 0, whiffRate: 0, executionRate: 0, wrongZone: 0, wrongZoneRate: 0, outRate: 0 };
    const wrongZone = pitchList.filter(p => p.execution === 'wrong-zone').length;
    const strikes = pitchList.filter(p => p.ballOrStrike !== 'ball').length;
    const calledStrikes = pitchList.filter(p => p.ballOrStrike === 'called-strike').length;
    const swingingStrikes = pitchList.filter(p => p.ballOrStrike === 'swinging-strike').length;
    const fouls = pitchList.filter(p => p.ballOrStrike === 'foul').length;
    const correct = pitchList.filter(p => p.correctPitch).length;
    const contactPitches = pitchList.filter(p => p.result !== 'none' && p.result !== 'strikeout');
    const contact = contactPitches.length;
    const outs = pitchList.filter(p => p.isOut).length;
    const totalSwings = swingingStrikes + fouls + contact;
    return {
      total, strikes, calledStrikes, swingingStrikes, fouls, correct, contact, outs,
      strikeRate: Math.round((strikes / total) * 100),
      calledStrikeRate: Math.round((calledStrikes / total) * 100),
      swingingStrikeRate: Math.round((swingingStrikes / total) * 100),
      foulRate: Math.round((fouls / total) * 100),
      whiffRate: totalSwings > 0 ? Math.round((swingingStrikes / totalSwings) * 100) : 0,
      executionRate: Math.round((correct / total) * 100),
      wrongZone,
      wrongZoneRate: Math.round((wrongZone / total) * 100),
      outRate: contact > 0 ? Math.round((contactPitches.filter(p => p.isOut).length / contact) * 100) : 0,
    };
  };

  const handleExportCSV = () => {
    const sessionMap = new Map(sessions.map(s => [s.id, s]));
    const headers = ['Date', 'Opponent', 'Pitcher', 'Inning', 'Batter #', 'Batter', 'Pitch Type', 'Zone', 'Execution', 'Ball/Strike', 'Result', 'Out'];
    const rows = filteredPitches.map(pitch => {
      const session = sessionMap.get(pitch.sessionId);
      return [
        session?.date ?? '',
        session?.opponent ?? 'Practice',
        pitch.pitcher,
        pitch.inning,
        pitch.batterNumber ?? '',
        pitch.batterName ?? '',
        PITCH_TYPES.find(pt => pt.value === pitch.pitchType)?.label ?? pitch.pitchType,
        pitch.zone ?? '',
        EXECUTION_OPTIONS.find(o => o.value === executionOf(pitch))!.label.replace(',', ' /'),
        pitch.ballOrStrike,
        RESULTS.find(r => r.value === pitch.result)?.label ?? pitch.result,
        pitch.isOut ? 'Yes' : 'No',
      ];
    });
    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pitch-chart-${selectedSeason.replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredPitches = useMemo(() => {
    if (selectedPitcher === 'all') return pitches;
    return pitches.filter(p => p.pitcher === selectedPitcher);
  }, [pitches, selectedPitcher]);

  const overallStats = useMemo(() => calculateStats(filteredPitches), [filteredPitches]);

  const statsByPitchType = useMemo(
    () => buildPitchTypeStats(filteredPitches, calculateStats),
    [filteredPitches]
  );

  // Per-pitcher pitch type stats for season view
  const pitchTypeByPitcher = useMemo(() => {
    return PITCHERS.map(pitcher => ({
      pitcher,
      total: pitches.filter(p => p.pitcher === pitcher).length,
      stats: buildPitchTypeStats(pitches.filter(p => p.pitcher === pitcher), calculateStats),
    }));
  }, [pitches]);

  const statsByInning = useMemo(() => {
    const innings = [...new Set(filteredPitches.map(p => p.inning))].sort((a, b) => a - b);
    return innings.map(inning => ({
      inning,
      stats: calculateStats(filteredPitches.filter(p => p.inning === inning)),
    }));
  }, [filteredPitches]);

  const statsByPitcher = useMemo(() => {
    return PITCHERS.map(pitcher => ({
      pitcher,
      stats: calculateStats(pitches.filter(p => p.pitcher === pitcher)),
    }));
  }, [pitches]);

  const statsByGame = useMemo(() => {
    return sessions.map(session => {
      const sp = filteredPitches.filter(p => p.sessionId === session.id);
      return {
        session,
        stats: calculateStats(sp),
        pitchTypeStats: buildPitchTypeStats(sp, calculateStats),
        pitchTypeByPitcher: PITCHERS.map(pitcher => ({
          pitcher,
          total: sp.filter(p => p.pitcher === pitcher).length,
          stats: buildPitchTypeStats(sp.filter(p => p.pitcher === pitcher), calculateStats),
        })),
        perPitcher: PITCHERS.map(pitcher => ({
          pitcher,
          stats: calculateStats(sp.filter(p => p.pitcher === pitcher)),
        })),
      };
    }).filter(g => g.stats.total > 0);
  }, [sessions, filteredPitches]);

  const pitchMix = useMemo(() => {
    if (filteredPitches.length === 0) return [];
    return PITCH_TYPE_GROUPS.map(group => {
      const groupPitches = filteredPitches.filter(p => group.pitches.some(pt => pt.value === p.pitchType));
      const count = groupPitches.length;
      const pct = Math.round((count / filteredPitches.length) * 100);
      const stats = calculateStats(groupPitches);
      return { label: group.label, count, pct, strikeRate: stats.strikeRate, whiffRate: stats.whiffRate };
    }).filter(g => g.count > 0);
  }, [filteredPitches]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 p-4 flex items-center justify-center">
        <p className="text-gray-500">Loading metrics...</p>
      </div>
    );
  }

  const showPerPitcher = selectedPitcher === 'all';

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-4xl mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Pitch Metrics</h1>
          <div className="flex gap-2">
            {filteredPitches.length > 0 && (
              <button onClick={handleExportCSV} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700">
                Export CSV
              </button>
            )}
            <Link href="/" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              Back to Chart
            </Link>
          </div>
        </div>

        {/* Filters + View Toggle */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-end">
            <div>
              <h2 className="text-sm font-medium text-gray-700 mb-2">Season</h2>
              <select
                value={selectedSeason}
                onChange={e => setSelectedSeason(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-gray-900 bg-white font-medium"
              >
                {seasons.map(s => (
                  <option key={s} value={s}>{s}{s === CURRENT_SEASON ? ' (current)' : ' (archived)'}</option>
                ))}
              </select>
            </div>
            <div>
              <h2 className="text-sm font-medium text-gray-700 mb-2">Pitcher</h2>
              <div className="flex gap-2">
                <button onClick={() => setSelectedPitcher('all')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${selectedPitcher === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>All</button>
                {PITCHERS.map(p => (
                  <button key={p} onClick={() => setSelectedPitcher(p)} className={`px-4 py-2 rounded-lg font-medium transition-colors ${selectedPitcher === p ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>{p}</button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-sm font-medium text-gray-700 mb-2">View</h2>
              <div className="flex gap-2">
                <button onClick={() => setView('season')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${view === 'season' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Season</button>
                <button onClick={() => setView('by-game')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${view === 'by-game' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>By Game</button>
                <button onClick={() => setView('hitters')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${view === 'hitters' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Hitters</button>
              </div>
            </div>
          </div>
        </div>

        {view === 'hitters' ? (
          <HittersView pitches={filteredPitches} battingPitches={battingPitches} sessions={sessions} />
        ) : filteredPitches.length === 0 ? (
          <div className="bg-white rounded-lg shadow p-8 text-center">
            <p className="text-gray-500">No pitch data recorded yet for {selectedSeason}.</p>
          </div>

        ) : view === 'by-game' ? (
          // ── By Game ──────────────────────────────────────────────────────
          <div className="space-y-4">
            {statsByGame.length === 0 ? (
              <div className="bg-white rounded-lg shadow p-8 text-center">
                <p className="text-gray-500">No game data available.</p>
              </div>
            ) : statsByGame.map(({ session, stats, pitchTypeStats, pitchTypeByPitcher: ptByP, perPitcher }) => (
              <div key={session.id} className="bg-white rounded-lg shadow p-4">
                <h2 className="text-base font-semibold text-gray-900 mb-3">
                  {session.opponent ? `vs ${session.opponent}` : 'Practice'} · {session.date}
                </h2>

                {/* Game overall stats */}
                <div className="grid grid-cols-3 gap-3 text-center mb-2">
                  <div className="bg-gray-50 rounded-lg p-2"><div className="text-xl font-bold text-gray-900">{stats.total}</div><div className="text-xs text-gray-500">Pitches</div></div>
                  <div className="bg-green-50 rounded-lg p-2"><div className="text-xl font-bold text-green-600">{stats.strikeRate}%</div><div className="text-xs text-gray-500">Strikes</div></div>
                  <div className="bg-blue-50 rounded-lg p-2"><div className="text-xl font-bold text-blue-600">{stats.executionRate}%</div><div className="text-xs text-gray-500">Correct</div></div>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center mb-4">
                  <div className="bg-gray-50 rounded-lg p-2"><div className="text-base font-bold text-green-700">{stats.calledStrikeRate}%</div><div className="text-xs text-gray-500">Called K</div></div>
                  <div className="bg-gray-50 rounded-lg p-2"><div className="text-base font-bold text-orange-600">{stats.swingingStrikeRate}%</div><div className="text-xs text-gray-500">Swing K</div></div>
                  <div className="bg-gray-50 rounded-lg p-2"><div className="text-base font-bold text-red-500">{stats.whiffRate}%</div><div className="text-xs text-gray-500">Whiff</div></div>
                  <div className="bg-purple-50 rounded-lg p-2"><div className="text-base font-bold text-purple-600">{stats.outRate}%</div><div className="text-xs text-gray-500">Out% (contact)</div></div>
                </div>

                {/* Pitcher summary row */}
                {showPerPitcher && (
                  <div className="overflow-x-auto mb-4">
                    <table className="w-full text-sm">
                      <thead><tr className="border-b">
                        <th className="text-left py-1.5 px-2">Pitcher</th>
                        <th className="text-center py-1.5 px-2">Pitches</th>
                        <th className="text-center py-1.5 px-2">Strike %</th>
                        <th className="text-center py-1.5 px-2">Correct %</th>
                        <th className="text-center py-1.5 px-2">Outs</th>
                      </tr></thead>
                      <tbody>
                        {perPitcher.filter(p => p.stats.total > 0).map(({ pitcher, stats: ps }) => (
                          <tr key={pitcher} className="border-b hover:bg-gray-50">
                            <td className="py-1.5 px-2 font-medium">{pitcher}</td>
                            <td className="text-center py-1.5 px-2">{ps.total}</td>
                            <td className="text-center py-1.5 px-2">{ps.strikeRate}%</td>
                            <td className="text-center py-1.5 px-2">{ps.executionRate}%</td>
                            <td className="text-center py-1.5 px-2">{ps.outs}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* By Pitch Type — combined, then per pitcher */}
                <p className="text-sm font-medium text-gray-700 mb-1">
                  {showPerPitcher ? 'All Pitchers' : perPitcher.find(p => p.stats.total > 0)?.pitcher ?? ''} — By Pitch Type
                </p>
                <div className="mb-3"><PitchTypeTable stats={pitchTypeStats} /></div>

                {showPerPitcher && ptByP.filter(p => p.total > 0).map(({ pitcher, stats: pts }) => (
                  <div key={pitcher} className="mb-3">
                    <p className="text-sm font-medium text-gray-700 mb-1">{pitcher} — By Pitch Type</p>
                    <PitchTypeTable stats={pts} />
                  </div>
                ))}
              </div>
            ))}
          </div>

        ) : (
          // ── Season ───────────────────────────────────────────────────────
          <>
            {/* Overall Stats */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Overall Stats</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center mb-4">
                <div className="bg-gray-50 rounded-lg p-4"><div className="text-3xl font-bold text-gray-900">{overallStats.total}</div><div className="text-sm text-gray-500">Total Pitches</div></div>
                <div className="bg-green-50 rounded-lg p-4"><div className="text-3xl font-bold text-green-600">{overallStats.strikeRate}%</div><div className="text-sm text-gray-500">Strike Rate</div></div>
                <div className="bg-blue-50 rounded-lg p-4"><div className="text-3xl font-bold text-blue-600">{overallStats.executionRate}%</div><div className="text-sm text-gray-500">Execution Rate</div></div>
                <div className="bg-purple-50 rounded-lg p-4"><div className="text-3xl font-bold text-purple-600">{overallStats.outRate}%</div><div className="text-sm text-gray-500">Out Rate (contact)</div></div>
              </div>
              <div className="border-t pt-4">
                <p className="text-sm font-medium text-gray-600 mb-3">Strike Breakdown</p>
                <div className="grid grid-cols-4 gap-3 text-center">
                  <div>
                    <div className="text-xl font-bold text-green-700">{overallStats.calledStrikeRate}%</div>
                    <div className="text-xs text-gray-500">Called</div>
                    <div className="text-xs text-gray-400">{overallStats.calledStrikes}</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-orange-600">{overallStats.swingingStrikeRate}%</div>
                    <div className="text-xs text-gray-500">Swinging</div>
                    <div className="text-xs text-gray-400">{overallStats.swingingStrikes}</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-yellow-600">{overallStats.foulRate}%</div>
                    <div className="text-xs text-gray-500">Foul</div>
                    <div className="text-xs text-gray-400">{overallStats.fouls}</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-red-500">{overallStats.whiffRate}%</div>
                    <div className="text-xs text-gray-500">Whiff</div>
                    <div className="text-xs text-gray-400">of swings</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Pitcher Comparison */}
            {showPerPitcher && (
              <div className="bg-white rounded-lg shadow p-4 mb-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Pitcher Comparison</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b">
                      <th className="text-left py-2 px-3">Pitcher</th>
                      <th className="text-center py-2 px-3">Pitches</th>
                      <th className="text-center py-2 px-3">Strike %</th>
                      <th className="text-center py-2 px-3">Execution %</th>
                      <th className="text-center py-2 px-3">Out %</th>
                      <th className="text-center py-2 px-3">Outs</th>
                    </tr></thead>
                    <tbody>
                      {statsByPitcher.map(({ pitcher, stats }) => (
                        <tr key={pitcher} className="border-b hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium">{pitcher}</td>
                          <td className="text-center py-2 px-3">{stats.total}</td>
                          <td className="text-center py-2 px-3"><span className={stats.strikeRate >= 60 ? 'text-green-600 font-medium' : ''}>{stats.strikeRate}%</span></td>
                          <td className="text-center py-2 px-3"><span className={stats.executionRate >= 80 ? 'text-blue-600 font-medium' : ''}>{stats.executionRate}%</span></td>
                          <td className="text-center py-2 px-3"><span className={stats.outRate >= 70 ? 'text-purple-600 font-medium' : ''}>{stats.outRate}%</span></td>
                          <td className="text-center py-2 px-3">{stats.outs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* By Pitch Type — combined + per pitcher */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-3">By Pitch Type</h2>
              <p className="text-sm font-medium text-gray-600 mb-2">
                {showPerPitcher ? 'All Pitchers' : selectedPitcher}
              </p>
              <div className="mb-4"><PitchTypeTable stats={statsByPitchType} /></div>

              {showPerPitcher && pitchTypeByPitcher.filter(p => p.total > 0).map(({ pitcher, stats: pts }) => (
                <div key={pitcher} className="mt-4">
                  <p className="text-sm font-medium text-gray-600 mb-2">{pitcher}</p>
                  <PitchTypeTable stats={pts} />
                </div>
              ))}
            </div>

            {/* Pitch Mix */}
            {pitchMix.length > 0 && (
              <div className="bg-white rounded-lg shadow p-4 mb-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Pitch Mix</h2>
                <div className="space-y-3">
                  {pitchMix.map(g => (
                    <div key={g.label}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-gray-700">{g.label}</span>
                        <span className="text-gray-500">{g.pct}% &nbsp;·&nbsp; {g.count} pitches &nbsp;·&nbsp; {g.strikeRate}% K &nbsp;·&nbsp; {g.whiffRate > 0 ? `${g.whiffRate}% whiff` : '—'}</span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-4">
                        <div
                          className="bg-blue-500 h-4 rounded-full"
                          style={{ width: `${g.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Location */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-1">Location (9 Zones)</h2>
              <p className="text-xs text-gray-500 mb-4">Where pitches crossed the plate, catcher&apos;s view. Darker = more pitches. K = strike %, ✓ = right pitch, right zone %, H = hits allowed.</p>
              {(() => {
                const groups = showPerPitcher
                  ? PITCHERS.map(p => ({ label: p, list: pitches.filter(x => x.pitcher === p) }))
                  : [{ label: selectedPitcher as string, list: filteredPitches }];
                const withZones = groups.map(g => ({ ...g, ...zoneCells(g.list) })).filter(g => g.total > 0);
                if (withZones.length === 0) return <p className="text-sm text-gray-400">No zone data yet. Zones are recorded on pitches charted from now on.</p>;
                return (
                  <div className="flex flex-wrap gap-6">
                    {withZones.map(g => (
                      <div key={g.label}>
                        <p className="text-sm font-medium text-gray-700 mb-2">{g.label} <span className="text-gray-400 font-normal">· {g.total} pitches</span></p>
                        <ZoneMap cells={g.cells} total={g.total} />
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Stats by Inning */}
            {statsByInning.length > 1 && (
              <div className="bg-white rounded-lg shadow p-4 mb-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Stats by Inning (Fatigue Analysis)</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b">
                      <th className="text-left py-2 px-3">Inning</th>
                      <th className="text-center py-2 px-3">Pitches</th>
                      <th className="text-center py-2 px-3">Strike %</th>
                      <th className="text-center py-2 px-3">Execution %</th>
                      <th className="text-center py-2 px-3">Out %</th>
                    </tr></thead>
                    <tbody>
                      {statsByInning.map(({ inning, stats }) => (
                        <tr key={inning} className="border-b hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium">Inning {inning}</td>
                          <td className="text-center py-2 px-3">{stats.total}</td>
                          <td className="text-center py-2 px-3">{stats.strikeRate}%</td>
                          <td className="text-center py-2 px-3">{stats.executionRate}%</td>
                          <td className="text-center py-2 px-3">{stats.outRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Key Insights */}
            <div className="bg-white rounded-lg shadow p-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Key Insights</h2>
              <div className="space-y-3">
                {(() => {
                  const insights: string[] = [];
                  const bestStrikePitch = PITCH_TYPES.reduce((best, pt) => {
                    const stats = statsByPitchType[pt.value];
                    if (stats.total >= 5 && stats.strikeRate > (statsByPitchType[best.value]?.strikeRate || 0)) return pt;
                    return best;
                  }, PITCH_TYPES[0]);
                  if (statsByPitchType[bestStrikePitch.value].total >= 5) {
                    insights.push(`Best strike pitch: ${bestStrikePitch.label} (${statsByPitchType[bestStrikePitch.value].strikeRate}% strikes)`);
                  }
                  const bestOutPitch = PITCH_TYPES.reduce((best, pt) => {
                    const stats = statsByPitchType[pt.value];
                    if (stats.contact >= 3 && stats.outRate > (statsByPitchType[best.value]?.outRate || 0)) return pt;
                    return best;
                  }, PITCH_TYPES[0]);
                  if (statsByPitchType[bestOutPitch.value].contact >= 3) {
                    insights.push(`Most effective pitch: ${bestOutPitch.label} (${statsByPitchType[bestOutPitch.value].outRate}% out rate on contact)`);
                  }
                  const lowExecution = PITCH_TYPES.filter(pt => {
                    const stats = statsByPitchType[pt.value];
                    return stats.total >= 5 && stats.executionRate < 70;
                  });
                  if (lowExecution.length > 0) {
                    insights.push(`Needs work: ${lowExecution.map(pt => pt.label).join(', ')} (low execution rate)`);
                  }
                  if (statsByInning.length >= 3) {
                    const firstHalf = statsByInning.slice(0, Math.floor(statsByInning.length / 2));
                    const secondHalf = statsByInning.slice(Math.floor(statsByInning.length / 2));
                    const fhStrikes = firstHalf.reduce((s, i) => s + i.stats.strikes, 0);
                    const fhTotal = firstHalf.reduce((s, i) => s + i.stats.total, 0);
                    const shStrikes = secondHalf.reduce((s, i) => s + i.stats.strikes, 0);
                    const shTotal = secondHalf.reduce((s, i) => s + i.stats.total, 0);
                    const fhRate = fhTotal > 0 ? Math.round((fhStrikes / fhTotal) * 100) : 0;
                    const shRate = shTotal > 0 ? Math.round((shStrikes / shTotal) * 100) : 0;
                    if (fhRate - shRate > 10) {
                      insights.push(`Fatigue indicator: Strike rate drops from ${fhRate}% to ${shRate}% in later innings`);
                    }
                  }
                  if (insights.length === 0) insights.push('Not enough data for insights yet. Keep charting!');
                  return insights.map((insight, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="text-blue-500">•</span>
                      <span className="text-gray-700">{insight}</span>
                    </div>
                  ));
                })()}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
