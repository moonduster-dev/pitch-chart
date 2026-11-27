'use client';

import { useState, useMemo, useEffect } from 'react';
import { collection, query, where, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { db, auth } from './lib/firebase';
import { useFirestoreCollection } from './hooks/useFirestore';
import { Pitch, Session, Pitcher, PitchType, BallStrike, PitchResult, PITCH_TYPES, PITCH_TYPE_GROUPS, PITCHERS, RESULTS, BALL_STRIKE_OPTIONS, CURRENT_SEASON, seasonOf, listSeasons } from './lib/types';
import Link from 'next/link';

export default function PitchChart() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setIsAuthenticated(!!user);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setLoginLoading(true);
    setLoginError('');
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
      setShowLogin(false);
      setLoginEmail('');
      setLoginPassword('');
    } catch {
      setLoginError('Incorrect email or password');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    if (auth) signOut(auth);
  };

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [viewSeason, setViewSeason] = useState(CURRENT_SEASON);
  const [pitcher, setPitcher] = useState<Pitcher>('Ashley');
  const [inning, setInning] = useState(1);

  // New game form
  const [showNewGame, setShowNewGame] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sessionRestored, setSessionRestored] = useState(false);
  const [newOpponent, setNewOpponent] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Current pitch being recorded
  const [selectedPitchType, setSelectedPitchType] = useState<PitchType | null>(null);
  const [correctPitch, setCorrectPitch] = useState<boolean | null>(null);
  const [ballOrStrike, setBallOrStrike] = useState<BallStrike | null>(null);
  const [result, setResult] = useState<PitchResult>('none');
  const [isOut, setIsOut] = useState<boolean | null>(null);

  const { data: sessions, add: addSession, remove: removeSession } = useFirestoreCollection<Session>('sessions', {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });

  const { data: pitches, loading: pitchesLoading, add, remove } = useFirestoreCollection<Pitch>('pitches', {
    whereField: 'sessionId',
    whereValue: activeSessionId ?? '',
    orderByField: 'timestamp',
    orderDirection: 'asc',
  });

  // When session changes, mark as not yet restored
  useEffect(() => {
    setSessionRestored(false);
  }, [activeSessionId]);

  // Once pitches load for a resumed game, restore inning to last recorded
  useEffect(() => {
    if (!sessionRestored && !pitchesLoading && activeSessionId !== null) {
      setSessionRestored(true);
      if (pitches.length > 0) {
        setInning(pitches[pitches.length - 1].inning);
      }
    }
  }, [sessionRestored, pitchesLoading, activeSessionId, pitches]);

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

  const activeSession = sessions.find(s => s.id === activeSessionId);
  const isArchived = activeSession !== undefined && seasonOf(activeSession) !== CURRENT_SEASON;
  const canEdit = isAuthenticated && !isArchived;

  const seasons = useMemo(() => listSeasons(sessions), [sessions]);
  const seasonSessions = useMemo(
    () => sessions.filter(s => seasonOf(s) === viewSeason),
    [sessions, viewSeason]
  );
  const viewingCurrentSeason = viewSeason === CURRENT_SEASON;

  const handleRecordPitch = async () => {
    if (!canRecord || !activeSessionId || !canEdit) return;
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
    if (canEdit && currentPitcherPitches.length > 0) {
      const lastPitch = currentPitcherPitches[currentPitcherPitches.length - 1];
      await remove(lastPitch.id);
    }
  };

  const handleDeleteGame = async (sessionId: string) => {
    if (!db) return;
    const firestore = db;
    const snap = await getDocs(query(collection(firestore, 'pitches'), where('sessionId', '==', sessionId)));
    await Promise.all(snap.docs.map(d => deleteDoc(doc(firestore, 'pitches', d.id))));
    await removeSession(sessionId);
    setConfirmDeleteId(null);
  };

  const handleCreateGame = async () => {
    const id = await addSession({
      date: newDate,
      ...(newOpponent.trim() ? { opponent: newOpponent.trim() } : {}),
      season: CURRENT_SEASON,
    } as Omit<Session, 'id'>);
    if (id) {
      setActiveSessionId(id);
      setShowNewGame(false);
      setNewOpponent('');
      setPitcher('Ashley');
      setInning(1);
      resetForm();
    }
  };

  const sessionStats = useMemo(() => {
    const stats = {
      totalPitches: currentPitcherPitches.length,
      strikes: currentPitcherPitches.filter(p => p.ballOrStrike !== 'ball').length,
      correctPitches: currentPitcherPitches.filter(p => p.correctPitch).length,
      outs: currentPitcherPitches.filter(p => p.isOut).length,
    };
    return {
      ...stats,
      strikeRate: stats.totalPitches > 0 ? Math.round((stats.strikes / stats.totalPitches) * 100) : 0,
      executionRate: stats.totalPitches > 0 ? Math.round((stats.correctPitches / stats.totalPitches) * 100) : 0,
    };
  }, [currentPitcherPitches]);

  // ── Game Picker ───────────────────────────────────────────────────────────
  if (!activeSessionId) {
    return (
      <div className="min-h-screen bg-gray-100 p-3">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-2xl font-bold text-gray-900">Pitch Chart</h1>
            <div className="flex items-center gap-2">
              <Link href="/metrics" className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm">
                View Metrics
              </Link>
              {isAuthenticated ? (
                <button onClick={handleLogout} className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm">
                  Logout
                </button>
              ) : (
                <button onClick={() => setShowLogin(true)} className="px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm">
                  Login
                </button>
              )}
            </div>
          </div>

          {/* Login Modal */}
          {showLogin && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg shadow-xl w-full max-w-sm">
                <div className="p-4 border-b border-gray-200">
                  <h3 className="text-lg font-semibold text-gray-900">Login to Edit</h3>
                </div>
                <form onSubmit={handleLogin} className="p-4 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={loginEmail}
                      onChange={(e) => { setLoginEmail(e.target.value); setLoginError(''); }}
                      placeholder="Enter email"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-800"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => { setLoginPassword(e.target.value); setLoginError(''); }}
                      placeholder="Enter password"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-800"
                    />
                    {loginError && <p className="text-red-600 text-sm mt-1">{loginError}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLogin(false)}
                      className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium disabled:opacity-50"
                    >
                      {loginLoading ? 'Logging in...' : 'Login'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {showNewGame ? (
            <div className="bg-white rounded-lg shadow p-3 mb-3">
              <h2 className="text-base font-semibold text-gray-900 mb-3">New Game</h2>
              <div className="mb-3">
                <label className="text-xs text-gray-500 mb-1 block">Date</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={e => setNewDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-gray-900"
                />
              </div>
              <div className="mb-3">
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
                  onClick={handleCreateGame}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700"
                >
                  Start Game
                </button>
                <button
                  onClick={() => setShowNewGame(false)}
                  className="px-4 py-2.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : isAuthenticated && viewingCurrentSeason ? (
            <button
              onClick={() => setShowNewGame(true)}
              className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold text-lg mb-3 hover:bg-blue-700"
            >
              + New Game
            </button>
          ) : null}

          {/* Season picker */}
          <div className="bg-white rounded-lg shadow p-3 mb-3">
            <label className="text-xs text-gray-500 mb-1 block">Season</label>
            <select
              value={viewSeason}
              onChange={e => { setViewSeason(e.target.value); setConfirmDeleteId(null); }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-gray-900 bg-white"
            >
              {seasons.map(s => (
                <option key={s} value={s}>
                  {s}{s === CURRENT_SEASON ? ' (current)' : ' (archived)'}
                </option>
              ))}
            </select>
            {!viewingCurrentSeason && (
              <p className="text-xs text-amber-700 mt-2">Archived season. Games can be viewed but not changed.</p>
            )}
          </div>

          {seasonSessions.length === 0 ? (
            <div className="bg-white rounded-lg shadow p-4 text-center text-sm text-gray-500">
              No games yet for {viewSeason}.
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow p-3">
              <h2 className="text-sm font-medium text-gray-700 mb-2">{viewingCurrentSeason ? 'Recent Games' : `${viewSeason} Games`}</h2>
              <div className="space-y-2">
                {seasonSessions.map(session => (
                  <div key={session.id} className="rounded-lg bg-gray-50">
                    {confirmDeleteId === session.id ? (
                      <div className="px-3 py-2.5 flex items-center justify-between">
                        <span className="text-sm text-gray-700">Delete this game and all its pitches?</span>
                        <div className="flex gap-2 ml-3 shrink-0">
                          <button
                            onClick={() => handleDeleteGame(session.id)}
                            className="px-3 py-1 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
                          >
                            Delete
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1 bg-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center">
                        <button
                          onClick={() => setActiveSessionId(session.id)}
                          className="flex-1 text-left px-3 py-2.5"
                        >
                          <div className="font-medium text-gray-900">
                            {session.opponent ? `vs ${session.opponent}` : 'Practice'}
                          </div>
                          <div className="text-sm text-gray-500">{session.date}</div>
                        </button>
                        {isAuthenticated && viewingCurrentSeason && (
                          <button
                            onClick={() => setConfirmDeleteId(session.id)}
                            className="px-3 py-2.5 text-gray-400 hover:text-red-500 transition-colors"
                            aria-label="Delete game"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}
                  </div>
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
    <div className="bg-gray-100 p-2">
      <div className="max-w-2xl mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">Pitch Chart</h1>
            <p className="text-xs text-gray-500">
              {activeSession?.opponent ? `vs ${activeSession.opponent}` : 'Practice'} · {activeSession?.date}
              {isArchived && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Archived · {seasonOf(activeSession)}</span>}
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => setActiveSessionId(null)}
              className="px-3 py-1.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm"
            >
              Games
            </button>
            <Link href="/metrics" className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm">
              Metrics
            </Link>
          </div>
        </div>

        {/* Pitcher + Inning */}
        <div className="bg-white rounded-lg shadow p-2.5 mb-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Pitcher</label>
              <div className="flex gap-1.5">
                {PITCHERS.map((p) => (
                  <button
                    key={p}
                    onClick={() => setPitcher(p)}
                    className={`flex-1 py-2 rounded-lg font-medium text-sm transition-colors ${
                      pitcher === p ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Inning</label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setInning(Math.max(1, inning - 1))}
                  className="w-8 h-8 rounded-full bg-gray-200 text-xl font-bold hover:bg-gray-300 flex items-center justify-center"
                >
                  -
                </button>
                <span className="text-2xl font-bold text-gray-900 w-8 text-center">{inning}</span>
                <button
                  onClick={() => setInning(inning + 1)}
                  className="w-8 h-8 rounded-full bg-gray-200 text-xl font-bold hover:bg-gray-300 flex items-center justify-center"
                >
                  +
                </button>
                <span className="text-xs text-gray-500">{currentInningPitches.length}p</span>
              </div>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="bg-white rounded-lg shadow p-2.5 mb-2">
          <div className="grid grid-cols-4 gap-2 text-center">
            <div>
              <div className="text-xl font-bold text-gray-900">{sessionStats.totalPitches}</div>
              <div className="text-xs text-gray-500">Pitches</div>
            </div>
            <div>
              <div className="text-xl font-bold text-green-600">{sessionStats.strikeRate}%</div>
              <div className="text-xs text-gray-500">Strikes</div>
            </div>
            <div>
              <div className="text-xl font-bold text-blue-600">{sessionStats.executionRate}%</div>
              <div className="text-xs text-gray-500">Correct</div>
            </div>
            <div>
              <div className="text-xl font-bold text-purple-600">{sessionStats.outs}</div>
              <div className="text-xs text-gray-500">Outs</div>
            </div>
          </div>
        </div>

        {/* Record Pitch */}
        <div className="bg-white rounded-lg shadow p-2.5 mb-2">

          {/* Pitch Type */}
          <div className="mb-2">
            <label className="text-xs text-gray-500 mb-1 block">Pitch Called</label>
            <div className="space-y-1.5">
              {PITCH_TYPE_GROUPS.map((group) => (
                <div key={group.label}>
                  <div className="text-xs text-gray-400 mb-0.5">{group.label}</div>
                  <div className="flex flex-wrap gap-1">
                    {group.pitches.map((pt) => (
                      <button
                        key={pt.value}
                        onClick={() => setSelectedPitchType(pt.value)}
                        className={`w-10 py-1.5 rounded-lg text-sm font-bold transition-colors ${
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
              ))}
            </div>
          </div>

          {/* Correct + Ball/Strike side by side */}
          <div className="grid grid-cols-2 gap-2 mb-2">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Correct Pitch?</label>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setCorrectPitch(true)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    correctPitch === true ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Yes
                </button>
                <button
                  onClick={() => setCorrectPitch(false)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    correctPitch === false ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  No
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Outcome</label>
              <div className="grid grid-cols-2 gap-1">
                {BALL_STRIKE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setBallOrStrike(opt.value)}
                    className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                      ballOrStrike === opt.value
                        ? opt.value === 'ball' ? 'bg-yellow-500 text-white' : 'bg-green-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Result */}
          <div className="mb-2">
            <label className="text-xs text-gray-500 mb-1 block">Result</label>
            <div className="grid grid-cols-3 gap-1.5">
              {RESULTS.map((r) => (
                <button
                  key={r.value}
                  onClick={() => {
                    setResult(r.value);
                    if (r.value === 'none') setIsOut(null);
                    else if (r.value === 'strikeout') setIsOut(true);
                    else setIsOut(null);
                  }}
                  className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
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

          {/* Out? (not needed for strikeout — always an out) */}
          {(result === 'bunt' || result === 'grounder' || result === 'flyball') && (
            <div className="mb-2">
              <label className="text-xs text-gray-500 mb-1 block">Out?</label>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setIsOut(true)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isOut === true ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Out
                </button>
                <button
                  onClick={() => setIsOut(false)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isOut === false ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Safe / Hit
                </button>
              </div>
            </div>
          )}

          {/* Record + Undo */}
          <div className="flex gap-2">
            <button
              onClick={handleRecordPitch}
              disabled={!canRecord || !canEdit}
              className={`flex-1 py-3 rounded-lg font-bold text-base transition-colors ${
                canRecord && canEdit
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-300 text-gray-500 cursor-not-allowed'
              }`}
            >
              {isArchived ? 'Archived (view only)' : isAuthenticated ? 'Record Pitch' : 'Login to Record'}
            </button>
            <button
              onClick={handleUndo}
              disabled={!canEdit || currentPitcherPitches.length === 0}
              className="px-4 py-3 rounded-lg font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50 text-sm"
            >
              Undo
            </button>
          </div>
        </div>

        {/* Recent Pitches */}
        <div className="bg-white rounded-lg shadow p-2.5">
          <h2 className="text-xs font-medium text-gray-700 mb-1.5">Recent Pitches — Inning {inning}</h2>
          {currentInningPitches.length === 0 ? (
            <p className="text-gray-400 text-xs">No pitches this inning</p>
          ) : (
            <div className="space-y-1">
              {currentInningPitches.slice(-5).reverse().map((pitch) => (
                <div key={pitch.id} className="flex items-center justify-between text-xs bg-gray-50 rounded px-2 py-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">
                      {PITCH_TYPES.find(pt => pt.value === pitch.pitchType)?.label}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded ${
                      pitch.correctPitch ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {pitch.correctPitch ? '✓' : '✗'}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded ${
                      pitch.ballOrStrike !== 'ball' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {BALL_STRIKE_OPTIONS.find(o => o.value === pitch.ballOrStrike)?.short ?? pitch.ballOrStrike}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {pitch.result !== 'none' && (
                      <>
                        <span className="text-gray-500">{pitch.result}</span>
                        <span className={`px-1.5 py-0.5 rounded ${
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
