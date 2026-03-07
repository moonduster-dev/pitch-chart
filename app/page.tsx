'use client';

import { useState, useMemo } from 'react';
import { useFirestoreCollection } from './hooks/useFirestore';
import { Pitch, Session, Pitcher, PitchType, PitchResult, PITCH_TYPES, PITCHERS, RESULTS } from './lib/types';
import Link from 'next/link';

export default function PitchChart() {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [pitcher, setPitcher] = useState<Pitcher>('Ashley');
  const [inning, setInning] = useState(1);

  // New session form
  const [showNewSession, setShowNewSession] = useState(false);
  const [newOpponent, setNewOpponent] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Current pitch being recorded
  const [selectedPitchType, setSelectedPitchType] = useState<PitchType | null>(null);
  const [correctPitch, setCorrectPitch] = useState<boolean | null>(null);
  const [ballOrStrike, setBallOrStrike] = useState<'ball' | 'strike' | null>(null);
  const [result, setResult] = useState<PitchResult>('none');
  const [isOut, setIsOut] = useState<boolean | null>(null);

  const { data: sessions, add: addSession } = useFirestoreCollection<Session>('sessions', {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });

  const { data: pitches, add, remove } = useFirestoreCollection<Pitch>('pitches', {
    whereField: 'sessionId',
    whereValue: activeSessionId ?? '',
    orderByField: 'timestamp',
    orderDirection: 'asc',
  });

  const currentPitcherPitches = useMemo(
    () => pitches.filter(p => p.pitcher === pitcher),
    [pitches, pitcher]
  );
  const currentInningPitches = useMemo(
    () => currentPitcherPitches.filter(p => p.inning === inning),
    [currentPitcherPitches, inning]
  );

  const resetForm = () => {
    setSelectedPitchType(null);
    setCorrectPitch(null);
    setBallOrStrike(null);
    setResult('none');
    setIsOut(null);
  };

  const canRecord =
    selectedPitchType !== null &&
    correctPitch !== null &&
    ballOrStrike !== null &&
    (result === 'none' || isOut !== null);

  const handleRecordPitch = async () => {
    if (!canRecord || !activeSessionId) return;
    await add({
      sessionId: activeSessionId,
      pitcher,
      inning,
      pitchType: selectedPitchType!,
      correctPitch: correctPitch!,
      ballOrStrike: ballOrStrike!,
      result,
      isOut: result === 'none' ? false : isOut!,
      timestamp: new Date(),
    } as Omit<Pitch, 'id'>);
    resetForm();
  };

  const handleUndo = async () => {
    if (currentPitcherPitches.length > 0) {
      const lastPitch = currentPitcherPitches[currentPitcherPitches.length - 1];
      await remove(lastPitch.id);
    }
  };

  const handleCreateSession = async () => {
    const id = await addSession({
      date: newDate,
      opponent: newOpponent.trim() || undefined,
    } as Omit<Session, 'id'>);
    if (id) {
      setActiveSessionId(id);
      setShowNewSession(false);
      setNewOpponent('');
    }
  };

  const sessionStats = useMemo(() => {
    const stats = {
      totalPitches: currentPitcherPitches.length,
      strikes: currentPitcherPitches.filter(p => p.ballOrStrike === 'strike').length,
      correctPitches: currentPitcherPitches.filter(p => p.correctPitch).length,
      outs: currentPitcherPitches.filter(p => p.isOut).length,
      contact: currentPitcherPitches.filter(p => p.result !== 'none' && p.result !== 'strikeout').length,
    };
    return {
      ...stats,
      strikeRate: stats.totalPitches > 0 ? Math.round((stats.strikes / stats.totalPitches) * 100) : 0,
      executionRate: stats.totalPitches > 0 ? Math.round((stats.correctPitches / stats.totalPitches) * 100) : 0,
    };
  }, [currentPitcherPitches]);

  const activeSession = sessions.find(s => s.id === activeSessionId);

  // ── Session Picker ────────────────────────────────────────────────────────
  if (!activeSessionId) {
    return (
      <div className="min-h-screen bg-gray-100 p-4">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-2xl font-bold text-gray-900">Pitch Chart</h1>
            <Link href="/metrics" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              View Metrics
            </Link>
          </div>

          {showNewSession ? (
            <div className="bg-white rounded-lg shadow p-4 mb-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">New Session</h2>
              <div className="mb-4">
                <label className="text-xs text-gray-500 mb-1 block">Date</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={e => setNewDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-gray-900"
                />
              </div>
              <div className="mb-4">
                <label className="text-xs text-gray-500 mb-1 block">Opponent (optional)</label>
                <input
                  type="text"
                  value={newOpponent}
                  onChange={e => setNewOpponent(e.target.value)}
                  placeholder="e.g. Tigers"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-gray-900"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleCreateSession}
                  className="flex-1 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700"
                >
                  Start Session
                </button>
                <button
                  onClick={() => setShowNewSession(false)}
                  className="px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowNewSession(true)}
              className="w-full py-4 bg-blue-600 text-white rounded-lg font-bold text-lg mb-4 hover:bg-blue-700"
            >
              + New Session
            </button>
          )}

          {sessions.length > 0 && (
            <div className="bg-white rounded-lg shadow p-4">
              <h2 className="text-sm font-medium text-gray-700 mb-3">Recent Sessions</h2>
              <div className="space-y-2">
                {sessions.map(session => (
                  <button
                    key={session.id}
                    onClick={() => setActiveSessionId(session.id)}
                    className="w-full text-left px-4 py-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors"
                  >
                    <div className="font-medium text-gray-900">
                      {session.opponent ? `vs ${session.opponent}` : 'Practice'}
                    </div>
                    <div className="text-sm text-gray-500">{session.date}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Charting Screen ───────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pitch Chart</h1>
            <p className="text-sm text-gray-500">
              {activeSession?.opponent ? `vs ${activeSession.opponent}` : 'Practice'} · {activeSession?.date}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setActiveSessionId(null)}
              className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm"
            >
              Sessions
            </button>
            <Link href="/metrics" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              Metrics
            </Link>
          </div>
        </div>

        {/* Pitcher Selection */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <h2 className="text-sm font-medium text-gray-700 mb-2">Pitcher</h2>
          <div className="flex gap-2">
            {PITCHERS.map((p) => (
              <button
                key={p}
                onClick={() => setPitcher(p)}
                className={`flex-1 py-3 px-4 rounded-lg font-medium text-lg transition-colors ${
                  pitcher === p
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Inning Selection */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <h2 className="text-sm font-medium text-gray-700 mb-2">Inning</h2>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setInning(Math.max(1, inning - 1))}
              className="w-12 h-12 rounded-full bg-gray-200 text-2xl font-bold hover:bg-gray-300"
            >
              -
            </button>
            <span className="text-4xl font-bold text-gray-900 w-16 text-center">{inning}</span>
            <button
              onClick={() => setInning(inning + 1)}
              className="w-12 h-12 rounded-full bg-gray-200 text-2xl font-bold hover:bg-gray-300"
            >
              +
            </button>
            <span className="text-sm text-gray-500 ml-4">
              {currentInningPitches.length} pitches this inning
            </span>
          </div>
        </div>

        {/* Session Stats */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <h2 className="text-sm font-medium text-gray-700 mb-2">{pitcher}&apos;s Session Stats</h2>
          <div className="grid grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold text-gray-900">{sessionStats.totalPitches}</div>
              <div className="text-xs text-gray-500">Pitches</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{sessionStats.strikeRate}%</div>
              <div className="text-xs text-gray-500">Strikes</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-blue-600">{sessionStats.executionRate}%</div>
              <div className="text-xs text-gray-500">Correct</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-purple-600">{sessionStats.outs}</div>
              <div className="text-xs text-gray-500">Outs</div>
            </div>
          </div>
        </div>

        {/* Pitch Recording */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <h2 className="text-sm font-medium text-gray-700 mb-3">Record Pitch</h2>

          {/* Pitch Type */}
          <div className="mb-4">
            <label className="text-xs text-gray-500 mb-1 block">Pitch Called</label>
            <div className="grid grid-cols-2 gap-2">
              {PITCH_TYPES.map((pt) => (
                <button
                  key={pt.value}
                  onClick={() => setSelectedPitchType(pt.value)}
                  className={`py-3 px-4 rounded-lg font-medium transition-colors ${
                    selectedPitchType === pt.value
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {pt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Correct Pitch */}
          <div className="mb-4">
            <label className="text-xs text-gray-500 mb-1 block">Threw Correct Pitch?</label>
            <div className="flex gap-2">
              <button
                onClick={() => setCorrectPitch(true)}
                className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                  correctPitch === true
                    ? 'bg-green-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Yes
              </button>
              <button
                onClick={() => setCorrectPitch(false)}
                className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                  correctPitch === false
                    ? 'bg-red-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                No
              </button>
            </div>
          </div>

          {/* Ball or Strike */}
          <div className="mb-4">
            <label className="text-xs text-gray-500 mb-1 block">Ball or Strike?</label>
            <div className="flex gap-2">
              <button
                onClick={() => setBallOrStrike('strike')}
                className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                  ballOrStrike === 'strike'
                    ? 'bg-green-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Strike
              </button>
              <button
                onClick={() => setBallOrStrike('ball')}
                className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                  ballOrStrike === 'ball'
                    ? 'bg-yellow-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Ball
              </button>
            </div>
          </div>

          {/* Result */}
          <div className="mb-4">
            <label className="text-xs text-gray-500 mb-1 block">Result</label>
            <div className="grid grid-cols-3 gap-2">
              {RESULTS.map((r) => (
                <button
                  key={r.value}
                  onClick={() => {
                    setResult(r.value);
                    if (r.value === 'none') setIsOut(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                    result === r.value
                      ? 'bg-purple-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Out? (only show if there was contact or strikeout) */}
          {result !== 'none' && (
            <div className="mb-4">
              <label className="text-xs text-gray-500 mb-1 block">Out?</label>
              <div className="flex gap-2">
                <button
                  onClick={() => setIsOut(true)}
                  className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                    isOut === true
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Out
                </button>
                <button
                  onClick={() => setIsOut(false)}
                  className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                    isOut === false
                      ? 'bg-red-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Safe / Hit
                </button>
              </div>
            </div>
          )}

          {/* Record Button */}
          <div className="flex gap-2">
            <button
              onClick={handleRecordPitch}
              disabled={!canRecord}
              className={`flex-1 py-4 rounded-lg font-bold text-lg transition-colors ${
                canRecord
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-300 text-gray-500 cursor-not-allowed'
              }`}
            >
              Record Pitch
            </button>
            <button
              onClick={handleUndo}
              disabled={currentPitcherPitches.length === 0}
              className="px-4 py-4 rounded-lg font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50"
            >
              Undo
            </button>
          </div>
        </div>

        {/* Recent Pitches */}
        <div className="bg-white rounded-lg shadow p-4">
          <h2 className="text-sm font-medium text-gray-700 mb-2">Recent Pitches (Inning {inning})</h2>
          {currentInningPitches.length === 0 ? (
            <p className="text-gray-500 text-sm">No pitches recorded this inning</p>
          ) : (
            <div className="space-y-2">
              {currentInningPitches.slice(-5).reverse().map((pitch) => (
                <div key={pitch.id} className="flex items-center justify-between text-sm bg-gray-50 rounded p-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">
                      {PITCH_TYPES.find(pt => pt.value === pitch.pitchType)?.label}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-xs ${
                      pitch.correctPitch ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {pitch.correctPitch ? '✓' : '✗'}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-xs ${
                      pitch.ballOrStrike === 'strike' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {pitch.ballOrStrike}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {pitch.result !== 'none' && (
                      <>
                        <span className="text-gray-500">{pitch.result}</span>
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          pitch.isOut ? 'bg-purple-100 text-purple-700' : 'bg-orange-100 text-orange-700'
                        }`}>
                          {pitch.isOut ? 'OUT' : 'SAFE'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
