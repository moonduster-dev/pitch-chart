'use client';

import { useState, useMemo } from 'react';
import { collection, query, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Pitch, Session, Pitcher, PitchType, PITCH_TYPES, PITCHERS, RESULTS } from '../lib/types';
import Link from 'next/link';
import { useEffect } from 'react';

interface PitchStats {
  total: number;
  strikes: number;
  correct: number;
  contact: number;
  outs: number;
  strikeRate: number;
  executionRate: number;
  outRate: number;
}

export default function MetricsPage() {
  const [pitches, setPitches] = useState<Pitch[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPitcher, setSelectedPitcher] = useState<Pitcher | 'all'>('all');
  const [view, setView] = useState<'season' | 'by-game'>('season');

  useEffect(() => {
    const fetchData = async () => {
      if (!db) {
        setLoading(false);
        return;
      }

      const [pitchSnap, sessionSnap] = await Promise.all([
        getDocs(query(collection(db, 'pitches'), orderBy('timestamp', 'desc'))),
        getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'))),
      ]);

      setPitches(pitchSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Pitch[]);
      setSessions(sessionSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Session[]);
      setLoading(false);
    };

    fetchData();
  }, []);

  const handleExportCSV = () => {
    const sessionMap = new Map(sessions.map(s => [s.id, s]));
    const headers = ['Date', 'Opponent', 'Pitcher', 'Inning', 'Pitch Type', 'Correct', 'Ball/Strike', 'Result', 'Out'];
    const rows = filteredPitches.map(pitch => {
      const session = sessionMap.get(pitch.sessionId);
      return [
        session?.date ?? '',
        session?.opponent ?? 'Practice',
        pitch.pitcher,
        pitch.inning,
        PITCH_TYPES.find(pt => pt.value === pitch.pitchType)?.label ?? pitch.pitchType,
        pitch.correctPitch ? 'Yes' : 'No',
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
    a.download = `pitch-chart-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredPitches = useMemo(() => {
    if (selectedPitcher === 'all') return pitches;
    return pitches.filter(p => p.pitcher === selectedPitcher);
  }, [pitches, selectedPitcher]);

  const calculateStats = (pitchList: Pitch[]): PitchStats => {
    const total = pitchList.length;
    if (total === 0) {
      return { total: 0, strikes: 0, correct: 0, contact: 0, outs: 0, strikeRate: 0, executionRate: 0, outRate: 0 };
    }

    const strikes = pitchList.filter(p => p.ballOrStrike === 'strike').length;
    const correct = pitchList.filter(p => p.correctPitch).length;
    const contactPitches = pitchList.filter(p => p.result !== 'none' && p.result !== 'strikeout');
    const contact = contactPitches.length;
    const outs = pitchList.filter(p => p.isOut).length;

    return {
      total,
      strikes,
      correct,
      contact,
      outs,
      strikeRate: Math.round((strikes / total) * 100),
      executionRate: Math.round((correct / total) * 100),
      outRate: contact > 0 ? Math.round((contactPitches.filter(p => p.isOut).length / contact) * 100) : 0,
    };
  };

  const overallStats = useMemo(() => calculateStats(filteredPitches), [filteredPitches]);

  const statsByPitchType = useMemo(() => {
    const stats: Record<PitchType, PitchStats> = {} as Record<PitchType, PitchStats>;
    PITCH_TYPES.forEach(pt => {
      const pitchesOfType = filteredPitches.filter(p => p.pitchType === pt.value);
      stats[pt.value] = calculateStats(pitchesOfType);
    });
    return stats;
  }, [filteredPitches]);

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
      const sessionPitches = filteredPitches.filter(p => p.sessionId === session.id);
      const pitchTypeStats = {} as Record<PitchType, PitchStats>;
      PITCH_TYPES.forEach(pt => {
        pitchTypeStats[pt.value] = calculateStats(sessionPitches.filter(p => p.pitchType === pt.value));
      });
      return {
        session,
        stats: calculateStats(sessionPitches),
        pitchTypeStats,
        perPitcher: PITCHERS.map(p => ({
          pitcher: p,
          stats: calculateStats(sessionPitches.filter(pitch => pitch.pitcher === p)),
        })),
      };
    }).filter(g => g.stats.total > 0);
  }, [sessions, filteredPitches]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 p-4 flex items-center justify-center">
        <p className="text-gray-500">Loading metrics...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Pitch Metrics</h1>
          <div className="flex gap-2">
            {filteredPitches.length > 0 && (
              <button
                onClick={handleExportCSV}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              >
                Export CSV
              </button>
            )}
            <Link
              href="/"
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Back to Chart
            </Link>
          </div>
        </div>

        {/* Filters + View Toggle */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-end">
            <div>
              <h2 className="text-sm font-medium text-gray-700 mb-2">Pitcher</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedPitcher('all')}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    selectedPitcher === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  All
                </button>
                {PITCHERS.map((p) => (
                  <button
                    key={p}
                    onClick={() => setSelectedPitcher(p)}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      selectedPitcher === p ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-sm font-medium text-gray-700 mb-2">View</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => setView('season')}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    view === 'season' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  Season
                </button>
                <button
                  onClick={() => setView('by-game')}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                    view === 'by-game' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  By Game
                </button>
              </div>
            </div>
          </div>
        </div>

        {filteredPitches.length === 0 ? (
          <div className="bg-white rounded-lg shadow p-8 text-center">
            <p className="text-gray-500">No pitch data recorded yet.</p>
          </div>
        ) : view === 'by-game' ? (
          <div className="space-y-4">
            {statsByGame.length === 0 ? (
              <div className="bg-white rounded-lg shadow p-8 text-center">
                <p className="text-gray-500">No game data available.</p>
              </div>
            ) : statsByGame.map(({ session, stats, pitchTypeStats, perPitcher }) => (
              <div key={session.id} className="bg-white rounded-lg shadow p-4">
                <h2 className="text-base font-semibold text-gray-900 mb-3">
                  {session.opponent ? `vs ${session.opponent}` : 'Practice'} · {session.date}
                </h2>
                {/* Game overall */}
                <div className="grid grid-cols-4 gap-3 text-center mb-4">
                  <div className="bg-gray-50 rounded-lg p-2">
                    <div className="text-xl font-bold text-gray-900">{stats.total}</div>
                    <div className="text-xs text-gray-500">Pitches</div>
                  </div>
                  <div className="bg-green-50 rounded-lg p-2">
                    <div className="text-xl font-bold text-green-600">{stats.strikeRate}%</div>
                    <div className="text-xs text-gray-500">Strikes</div>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-2">
                    <div className="text-xl font-bold text-blue-600">{stats.executionRate}%</div>
                    <div className="text-xs text-gray-500">Correct</div>
                  </div>
                  <div className="bg-purple-50 rounded-lg p-2">
                    <div className="text-xl font-bold text-purple-600">{stats.outRate}%</div>
                    <div className="text-xs text-gray-500">Out% (contact)</div>
                  </div>
                </div>
                {/* Per pitcher breakdown */}
                {selectedPitcher === 'all' && (
                  <div className="overflow-x-auto mb-4">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left py-1.5 px-2">Pitcher</th>
                          <th className="text-center py-1.5 px-2">Pitches</th>
                          <th className="text-center py-1.5 px-2">Strike %</th>
                          <th className="text-center py-1.5 px-2">Correct %</th>
                          <th className="text-center py-1.5 px-2">Outs</th>
                        </tr>
                      </thead>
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

                {/* Stats by Pitch Type */}
                <h3 className="text-sm font-medium text-gray-700 mb-2">By Pitch Type</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-1.5 px-2">Pitch</th>
                        <th className="text-center py-1.5 px-2">Count</th>
                        <th className="text-center py-1.5 px-2">Strike %</th>
                        <th className="text-center py-1.5 px-2">Correct %</th>
                        <th className="text-center py-1.5 px-2">Contact</th>
                        <th className="text-center py-1.5 px-2">Out %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PITCH_TYPES.filter(pt => pitchTypeStats[pt.value].total > 0).map(pt => {
                        const ps = pitchTypeStats[pt.value];
                        return (
                          <tr key={pt.value} className="border-b hover:bg-gray-50">
                            <td className="py-1.5 px-2 font-medium">{pt.label}</td>
                            <td className="text-center py-1.5 px-2">{ps.total}</td>
                            <td className="text-center py-1.5 px-2">
                              <span className={ps.strikeRate >= 60 ? 'text-green-600 font-medium' : ''}>
                                {ps.strikeRate}%
                              </span>
                            </td>
                            <td className="text-center py-1.5 px-2">
                              <span className={ps.executionRate >= 80 ? 'text-blue-600 font-medium' : ''}>
                                {ps.executionRate}%
                              </span>
                            </td>
                            <td className="text-center py-1.5 px-2">{ps.contact}</td>
                            <td className="text-center py-1.5 px-2">
                              <span className={ps.outRate >= 70 ? 'text-purple-600 font-medium' : ''}>
                                {ps.outRate > 0 ? `${ps.outRate}%` : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Overall Stats */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Overall Stats</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="text-3xl font-bold text-gray-900">{overallStats.total}</div>
                  <div className="text-sm text-gray-500">Total Pitches</div>
                </div>
                <div className="bg-green-50 rounded-lg p-4">
                  <div className="text-3xl font-bold text-green-600">{overallStats.strikeRate}%</div>
                  <div className="text-sm text-gray-500">Strike Rate</div>
                </div>
                <div className="bg-blue-50 rounded-lg p-4">
                  <div className="text-3xl font-bold text-blue-600">{overallStats.executionRate}%</div>
                  <div className="text-sm text-gray-500">Execution Rate</div>
                </div>
                <div className="bg-purple-50 rounded-lg p-4">
                  <div className="text-3xl font-bold text-purple-600">{overallStats.outRate}%</div>
                  <div className="text-sm text-gray-500">Out Rate (on contact)</div>
                </div>
              </div>
            </div>

            {/* Pitcher Comparison (only show when viewing all) */}
            {selectedPitcher === 'all' && (
              <div className="bg-white rounded-lg shadow p-4 mb-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Pitcher Comparison</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 px-3">Pitcher</th>
                        <th className="text-center py-2 px-3">Pitches</th>
                        <th className="text-center py-2 px-3">Strike %</th>
                        <th className="text-center py-2 px-3">Execution %</th>
                        <th className="text-center py-2 px-3">Out %</th>
                        <th className="text-center py-2 px-3">Outs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statsByPitcher.map(({ pitcher, stats }) => (
                        <tr key={pitcher} className="border-b hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium">{pitcher}</td>
                          <td className="text-center py-2 px-3">{stats.total}</td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.strikeRate >= 60 ? 'text-green-600 font-medium' : ''}>
                              {stats.strikeRate}%
                            </span>
                          </td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.executionRate >= 80 ? 'text-blue-600 font-medium' : ''}>
                              {stats.executionRate}%
                            </span>
                          </td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.outRate >= 70 ? 'text-purple-600 font-medium' : ''}>
                              {stats.outRate}%
                            </span>
                          </td>
                          <td className="text-center py-2 px-3">{stats.outs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Stats by Pitch Type */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Stats by Pitch Type</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 px-3">Pitch Type</th>
                      <th className="text-center py-2 px-3">Count</th>
                      <th className="text-center py-2 px-3">Strike %</th>
                      <th className="text-center py-2 px-3">Execution %</th>
                      <th className="text-center py-2 px-3">Contact</th>
                      <th className="text-center py-2 px-3">Out %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PITCH_TYPES.map(pt => {
                      const stats = statsByPitchType[pt.value];
                      return (
                        <tr key={pt.value} className="border-b hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium">{pt.label}</td>
                          <td className="text-center py-2 px-3">{stats.total}</td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.strikeRate >= 60 ? 'text-green-600 font-medium' : ''}>
                              {stats.strikeRate}%
                            </span>
                          </td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.executionRate >= 80 ? 'text-blue-600 font-medium' : ''}>
                              {stats.executionRate}%
                            </span>
                          </td>
                          <td className="text-center py-2 px-3">{stats.contact}</td>
                          <td className="text-center py-2 px-3">
                            <span className={stats.outRate >= 70 ? 'text-purple-600 font-medium' : ''}>
                              {stats.outRate}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Stats by Inning (Fatigue Analysis) */}
            {statsByInning.length > 1 && (
              <div className="bg-white rounded-lg shadow p-4 mb-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Stats by Inning (Fatigue Analysis)</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 px-3">Inning</th>
                        <th className="text-center py-2 px-3">Pitches</th>
                        <th className="text-center py-2 px-3">Strike %</th>
                        <th className="text-center py-2 px-3">Execution %</th>
                        <th className="text-center py-2 px-3">Out %</th>
                      </tr>
                    </thead>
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

                  // Best pitch by strike rate
                  const bestStrikePitch = PITCH_TYPES.reduce((best, pt) => {
                    const stats = statsByPitchType[pt.value];
                    if (stats.total >= 5 && stats.strikeRate > (statsByPitchType[best.value]?.strikeRate || 0)) {
                      return pt;
                    }
                    return best;
                  }, PITCH_TYPES[0]);
                  if (statsByPitchType[bestStrikePitch.value].total >= 5) {
                    insights.push(`Best strike pitch: ${bestStrikePitch.label} (${statsByPitchType[bestStrikePitch.value].strikeRate}% strikes)`);
                  }

                  // Best pitch by out rate
                  const bestOutPitch = PITCH_TYPES.reduce((best, pt) => {
                    const stats = statsByPitchType[pt.value];
                    if (stats.contact >= 3 && stats.outRate > (statsByPitchType[best.value]?.outRate || 0)) {
                      return pt;
                    }
                    return best;
                  }, PITCH_TYPES[0]);
                  if (statsByPitchType[bestOutPitch.value].contact >= 3) {
                    insights.push(`Most effective pitch: ${bestOutPitch.label} (${statsByPitchType[bestOutPitch.value].outRate}% out rate on contact)`);
                  }

                  // Execution issues
                  const lowExecution = PITCH_TYPES.filter(pt => {
                    const stats = statsByPitchType[pt.value];
                    return stats.total >= 5 && stats.executionRate < 70;
                  });
                  if (lowExecution.length > 0) {
                    insights.push(`Needs work: ${lowExecution.map(pt => pt.label).join(', ')} (low execution rate)`);
                  }

                  // Fatigue analysis
                  if (statsByInning.length >= 3) {
                    const firstHalf = statsByInning.slice(0, Math.floor(statsByInning.length / 2));
                    const secondHalf = statsByInning.slice(Math.floor(statsByInning.length / 2));

                    const firstHalfStrikes = firstHalf.reduce((sum, i) => sum + i.stats.strikes, 0);
                    const firstHalfTotal = firstHalf.reduce((sum, i) => sum + i.stats.total, 0);
                    const secondHalfStrikes = secondHalf.reduce((sum, i) => sum + i.stats.strikes, 0);
                    const secondHalfTotal = secondHalf.reduce((sum, i) => sum + i.stats.total, 0);

                    const firstHalfRate = firstHalfTotal > 0 ? Math.round((firstHalfStrikes / firstHalfTotal) * 100) : 0;
                    const secondHalfRate = secondHalfTotal > 0 ? Math.round((secondHalfStrikes / secondHalfTotal) * 100) : 0;

                    if (firstHalfRate - secondHalfRate > 10) {
                      insights.push(`Fatigue indicator: Strike rate drops from ${firstHalfRate}% to ${secondHalfRate}% in later innings`);
                    }
                  }

                  if (insights.length === 0) {
                    insights.push('Not enough data for insights yet. Keep charting!');
                  }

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
