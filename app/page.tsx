'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { collection, query, where, getDocs, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { db, auth } from './lib/firebase';
import { useFirestoreCollection } from './hooks/useFirestore';
import { Pitch, Session, Player, LineupSpot, Zone, zoneTag, Execution, EXECUTION_OPTIONS, executionOf, Pitcher, PitchType, BallStrike, PitchResult, PITCH_TYPES, PITCH_TYPE_GROUPS, PITCHERS, BALL_STRIKE_OPTIONS, CONTACT_RESULTS, RESULTS, ContactResult, isStrike, isContactResult, CURRENT_SEASON, seasonOf, listSeasons } from './lib/types';
import { walkPitches, walkByGame, kindOfPitch, nextSpot, batterFields, batterUpdate, batterKey, spotLabel, step } from './lib/atbat';
import ScoutingCard from './components/ScoutingCard';
import UndoConfirm from './components/UndoConfirm';
import DbError from './components/DbError';
import { isDemo, demoStore, demoPitches } from './lib/demo';
import LineupEditor from './components/LineupEditor';
import BatterBar, { BatterPicker } from './components/BatterBar';
import BattingPanel from './components/BattingPanel';
import { ZonePicker } from './components/ZoneGrid';
import Link from 'next/link';

const NO_LINEUP: LineupSpot[] = [];

export default function PitchChart() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    if (isDemo()) {
      // Demo data is in-memory only, so let anyone try recording
      const t = setTimeout(() => setIsAuthenticated(true), 0);
      return () => clearTimeout(t);
    }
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
  const [execution, setExecution] = useState<Execution | null>(null);
  const [ballOrStrike, setBallOrStrike] = useState<BallStrike | null>(null);
  const [contact, setContact] = useState<ContactResult | null>(null); // in play only
  const [isOut, setIsOut] = useState<boolean | null>(null);           // in play only
  const [foulBunt, setFoulBunt] = useState(false);                     // foul with 2 strikes
  const [zone, setZone] = useState<Zone | null>(null);

  // We're pitching (our pitchers vs their hitters) or batting (our hitters vs their pitcher)
  const [mode, setMode] = useState<'pitching' | 'batting'>('pitching');
  const [editingLineup, setEditingLineup] = useState<'us' | 'opp' | null>(null);
  const [manualOppSpot, setManualOppSpot] = useState<number | null>(null);
  const [picking, setPicking] = useState<'current' | string | null>(null);

  const { data: sessions, add: addSession, remove: removeSession, error: sessionsError } = useFirestoreCollection<Session>('sessions', {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });

  const { data: roster, add: addPlayer } = useFirestoreCollection<Player>('players');

  const { data: pitches, loading: pitchesLoading, add, remove, update, error: pitchesError } = useFirestoreCollection<Pitch>('pitches', {
    whereField: 'sessionId',
    whereValue: activeSessionId ?? '',
    orderByField: 'timestamp',
    orderDirection: 'asc',
  });

  // When session changes, mark as not yet restored
  useEffect(() => {
    setSessionRestored(false);
    setManualOppSpot(null);
  }, [activeSessionId]);

  // Once pitches load for a resumed game, restore inning to last recorded
  useEffect(() => {
    // Wait until the list holds this game's pitches (not the previous query's results)
    const loadedForThisGame = pitches.every(p => p.sessionId === activeSessionId);
    if (!sessionRestored && !pitchesLoading && activeSessionId !== null && loadedForThisGame) {
      setSessionRestored(true);
      setInning(pitches.length > 0 ? pitches[pitches.length - 1].inning : 1);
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
    setExecution(null);
    setBallOrStrike(null);
    setContact(null);
    setIsOut(null);
    setFoulBunt(false);
    setZone(null);
  };

  const activeSession = sessions.find(s => s.id === activeSessionId);
  const isArchived = activeSession !== undefined && seasonOf(activeSession) !== CURRENT_SEASON;
  const canEdit = isAuthenticated && !isArchived;

  const ourLineup = activeSession?.ourLineup ?? NO_LINEUP;
  const oppLineup = activeSession?.oppLineup ?? NO_LINEUP;

  // Count and batter for their hitters, across both of our pitchers
  const { walked: pitchingWalked, count: oppCount } = useMemo(() => walkPitches(pitches, kindOfPitch), [pitches]);
  const oppSpot = manualOppSpot ?? nextSpot(pitchingWalked, oppLineup.length);

  // What the pitch being entered does, given the count:
  //   called/swinging strike with 2 strikes = strikeout; foul bunt with 2 strikes = strikeout;
  //   in play needs contact type + out/safe; ball 4 = walk and HBP end the at-bat via the count logic.
  const twoStrikes = oppCount.strikes === 2;
  const pitchResult: PitchResult =
    ballOrStrike === 'in-play' ? (contact ?? 'none')
    : (ballOrStrike === 'called-strike' || ballOrStrike === 'swinging-strike') && twoStrikes ? 'strikeout'
    : ballOrStrike === 'foul' && twoStrikes && foulBunt ? 'strikeout'
    : 'none';
  const pitchIsOut = pitchResult === 'strikeout' || (ballOrStrike === 'in-play' && isOut === true);
  const inPlayIncomplete = ballOrStrike === 'in-play' && (contact === null || isOut === null);
  const pitchEnds = ballOrStrike && !inPlayIncomplete
    ? step(oppCount, kindOfPitch({ ballOrStrike, result: pitchResult, isOut: pitchIsOut } as Pitch)).ended
    : null;
  const canRecord =
    selectedPitchType !== null &&
    execution !== null &&
    ballOrStrike !== null &&
    (zone !== null || ballOrStrike === 'hbp') &&
    (ballOrStrike !== 'in-play' || (contact !== null && isOut !== null));
  const walkedById = useMemo(() => new Map(pitchingWalked.map(w => [w.pitch.id, w])), [pitchingWalked]);

  // Earlier games vs this same opponent, for the scouting card
  const priorGames = useMemo(() => {
    const opp = activeSession?.opponent?.trim().toLowerCase();
    if (!opp) return [];
    return sessions.filter(s => s.id !== activeSessionId && s.opponent?.trim().toLowerCase() === opp);
  }, [sessions, activeSessionId, activeSession?.opponent]);
  const priorGameIds = priorGames.map(s => s.id).slice(0, 30).join(',');
  const [priorPitches, setPriorPitches] = useState<Pitch[]>([]);
  useEffect(() => {
    let cancelled = false;
    const firestore = db;
    const ids = priorGameIds ? priorGameIds.split(',') : [];
    (async () => {
      if (isDemo()) { if (!cancelled) setPriorPitches(demoPitches().filter(p => ids.includes(p.sessionId))); return; }
      if (!firestore || ids.length === 0) { if (!cancelled) setPriorPitches([]); return; }
      const snap = await getDocs(query(collection(firestore, 'pitches'), where('sessionId', 'in', ids)));
      if (!cancelled) setPriorPitches(snap.docs.map(d => ({ id: d.id, ...d.data() })) as Pitch[]);
    })();
    return () => { cancelled = true; };
  }, [priorGameIds]);

  const currentOppBatterKey = batterKey({ batterName: oppLineup[oppSpot]?.name, batterNumber: oppLineup[oppSpot]?.number });
  const scoutingWalked = useMemo(() => {
    if (!currentOppBatterKey) return [];
    const all = [...walkByGame(priorPitches, kindOfPitch), ...pitchingWalked];
    return all.filter(w => batterKey(w.pitch) === currentOppBatterKey);
  }, [priorPitches, pitchingWalked, currentOppBatterKey]);
  const gameLabelOf = useCallback(
    (sid: string) => sessions.find(s => s.id === sid)?.date ?? 'Earlier game',
    [sessions]
  );

  const saveLineup = async (which: 'us' | 'opp', lineup: LineupSpot[]) => {
    if (!activeSessionId) return;
    const fields = which === 'us' ? { ourLineup: lineup } : { oppLineup: lineup };
    if (isDemo()) demoStore.update('sessions', activeSessionId, fields);
    else if (db) await updateDoc(doc(db, 'sessions', activeSessionId), fields);
    else return;
    if (which === 'us') {
      // Remember new names on our roster for next game
      const known = new Set(roster.map(p => p.name.toLowerCase()));
      for (const s of lineup) {
        if (s.name && !known.has(s.name.toLowerCase())) {
          known.add(s.name.toLowerCase());
          await addPlayer({ name: s.name, ...(s.number ? { number: s.number } : {}) } as Omit<Player, 'id'>);
        }
      }
    }
  };

  // Offer to copy a lineup from a previous game (same opponent for theirs, any game for ours)
  const lineupToCopy = (which: 'us' | 'opp'): { label: string; lineup: LineupSpot[] } | undefined => {
    const prev = sessions.find(s =>
      s.id !== activeSessionId &&
      (which === 'us' ? (s.ourLineup?.length ?? 0) > 0
        : (s.oppLineup?.length ?? 0) > 0 && !!activeSession?.opponent && s.opponent?.toLowerCase() === activeSession.opponent.toLowerCase())
    );
    if (!prev) return undefined;
    return {
      label: `lineup from ${prev.opponent ? `vs ${prev.opponent}` : 'practice'} (${prev.date})`,
      lineup: (which === 'us' ? prev.ourLineup : prev.oppLineup) ?? [],
    };
  };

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
      correctPitch: execution === 'right',
      execution: execution!,
      ballOrStrike: ballOrStrike!,
      result: pitchResult,
      isOut: pitchIsOut,
      ...(zone ? { zone } : {}),
      timestamp: new Date(),
      ...batterFields(oppLineup, oppSpot),
    } as Omit<Pitch, 'id'>);
    setManualOppSpot(null);
    resetForm();
  };

  // Undo removes the most recent pitch in this game, whichever pitcher threw it, after a confirm.
  // The confirm is tied to that pitch's id, so it disappears on its own if anything else changes.
  const lastPitch = pitches[pitches.length - 1];
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);
  const confirmingUndo = !!lastPitch && confirmUndoId === lastPitch.id;
  const undoSummary = lastPitch
    ? [
        `${lastPitch.pitcher}'s ${lastPitch.pitchType}`,
        lastPitch.zone ? zoneTag(lastPitch.zone) : null,
        BALL_STRIKE_OPTIONS.find(o => o.value === lastPitch.ballOrStrike)?.label,
        lastPitch.result !== 'none' ? `${RESULTS.find(r => r.value === lastPitch.result)?.label ?? lastPitch.result}${isContactResult(lastPitch.result) ? (lastPitch.isOut ? ' (out)' : ' (safe)') : ''}` : null,
      ].filter(Boolean).join(' · ') + (lastPitch.batterName || lastPitch.batterNumber ? ` to ${spotLabel(lastPitch)}` : '')
    : '';
  const handleUndo = async () => {
    if (canEdit && lastPitch && confirmingUndo) {
      setConfirmUndoId(null);
      await remove(lastPitch.id);
      setManualOppSpot(null);
    }
  };

  const handleDeleteGame = async (sessionId: string) => {
    if (isDemo()) {
      for (const name of ['pitches', 'battingPitches']) {
        demoStore.list(name).filter(d => d.sessionId === sessionId).forEach(d => demoStore.remove(name, d.id));
      }
      await removeSession(sessionId);
      setConfirmDeleteId(null);
      return;
    }
    if (!db) return;
    const firestore = db;
    for (const name of ['pitches', 'battingPitches']) {
      const snap = await getDocs(query(collection(firestore, name), where('sessionId', '==', sessionId)));
      await Promise.all(snap.docs.map(d => deleteDoc(doc(firestore, name, d.id))));
    }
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
      setMode('pitching');
      resetForm();
    }
  };

  const sessionStats = useMemo(() => {
    const stats = {
      totalPitches: currentPitcherPitches.length,
      strikes: currentPitcherPitches.filter(p => isStrike(p.ballOrStrike)).length,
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
  // Laid out to fit an iPhone screen without scrolling; recent pitches sit below the Record button.
  const chooseOutcome = (value: BallStrike) => {
    setBallOrStrike(value);
    // In-play details and foul bunt only apply to their own outcome
    if (value !== 'in-play') { setContact(null); setIsOut(null); }
    if (value !== 'foul') setFoulBunt(false);
  };
  const inPlay = ballOrStrike === 'in-play';
  const foulBuntAllowed = ballOrStrike === 'foul' && twoStrikes;
  const endLabel: Record<string, string> = { k: 'Strikeout', bb: 'Walk', hbp: 'HBP', hit: 'Hit', out: 'Out' };
  const tap = 'rounded-md text-[11px] md:text-sm md:py-3 font-medium leading-tight transition-colors';
  const off = 'bg-gray-100 text-gray-700 active:bg-gray-200';

  return (
    <div className="bg-gray-100 px-2 pt-1.5 pb-2">
      <div className="max-w-2xl md:max-w-3xl lg:max-w-6xl mx-auto">

        {/* Top bar: game + nav */}
        <div className="flex items-center gap-1.5 mb-1.5">
          <div className="min-w-0 flex-1 text-sm font-bold text-gray-900 truncate leading-tight">
            {activeSession?.opponent ? `vs ${activeSession.opponent}` : 'Practice'}{' '}
            <span className="font-normal text-xs text-gray-500">{activeSession?.date}</span>
            {isArchived && <span className="ml-1 px-1 rounded bg-amber-100 text-amber-800 text-[10px] font-medium">Archived</span>}
          </div>
          <button onClick={() => setActiveSessionId(null)} className="px-2.5 py-1 bg-gray-200 text-gray-700 rounded-md text-xs">Games</button>
          <Link href="/metrics" className="px-2.5 py-1 bg-blue-600 text-white rounded-md text-xs">Metrics</Link>
        </div>

        <DbError error={pitchesError ?? sessionsError} />

        {/* Mode + inning */}
        <div className="flex items-stretch gap-1.5 mb-1.5">
          <div className="flex-1 grid grid-cols-2 gap-0.5 bg-white rounded-lg shadow p-0.5">
            {(['pitching', 'batting'] as const).map(m => (
              <button
                key={m}
                onClick={() => { setMode(m); setPicking(null); }}
                className={`py-1.5 rounded-md text-xs font-bold transition-colors ${mode === m ? 'bg-gray-800 text-white' : 'text-gray-600'}`}
              >
                {m === 'pitching' ? "We're Pitching" : "We're Batting"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-white rounded-lg shadow px-1.5">
            <span className="text-[10px] text-gray-500">Inn</span>
            <button onClick={() => setInning(Math.max(1, inning - 1))} className="w-7 h-7 rounded-full bg-gray-200 font-bold" aria-label="Previous inning">-</button>
            <span className="text-lg font-bold text-gray-900 w-5 text-center">{inning}</span>
            <button onClick={() => setInning(inning + 1)} className="w-7 h-7 rounded-full bg-gray-200 font-bold" aria-label="Next inning">+</button>
          </div>
        </div>

        {mode === 'batting' && activeSessionId ? (
          <BattingPanel
            sessionId={activeSessionId}
            inning={inning}
            lineup={ourLineup}
            canEdit={canEdit}
            isAuthenticated={isAuthenticated}
            isArchived={isArchived}
            onEditLineup={() => setEditingLineup('us')}
          />
        ) : <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-3 lg:items-start">

        <div className="bg-white rounded-lg shadow p-2 mb-2">

          {/* Pitcher + live stats */}
          <div className="flex items-center gap-1 mb-1.5">
            {PITCHERS.map(p => (
              <button
                key={p}
                onClick={() => setPitcher(p)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${pitcher === p ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700'}`}
              >
                {p}
              </button>
            ))}
            <div className="ml-auto flex gap-2 text-[11px] text-gray-600 whitespace-nowrap">
              <span><b className="text-gray-900">{sessionStats.totalPitches}</b>p</span>
              <span><b className="text-green-700">{sessionStats.strikeRate}%</b> K</span>
              <span><b className="text-blue-700">{sessionStats.executionRate}%</b> ✓</span>
              <span><b className="text-purple-700">{sessionStats.outs}</b> out</span>
            </div>
          </div>

          <BatterBar
            lineup={oppLineup}
            spot={oppSpot}
            count={oppCount}
            canEdit={canEdit}
            onChangeBatter={() => setPicking('current')}
            onEditLineup={() => setEditingLineup('opp')}
          />

          {currentOppBatterKey && activeSessionId && (
            <ScoutingCard walked={scoutingWalked} gameLabelOf={gameLabelOf} currentSessionId={activeSessionId} />
          )}

          {/* Pitch called (the codes already name the pitch, so no group labels) + zone */}
          <div className="flex gap-2 items-start mb-1.5">
            <div className="flex-[4] min-w-0 space-y-1">
              {PITCH_TYPE_GROUPS.map(group => (
                <div key={group.label} className="grid grid-cols-7 gap-0.5">
                  {group.pitches.map(pt => (
                    <button
                      key={pt.value}
                      onClick={() => setSelectedPitchType(pt.value)}
                      className={`h-9 md:h-12 rounded-md text-xs md:text-base font-bold transition-colors ${
                        selectedPitchType === pt.value ? 'bg-blue-600 text-white' : off
                      }`}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="flex-[3] min-w-0">
              <ZonePicker value={zone} onChange={setZone} compact />
            </div>
          </div>

          {/* Execution */}
          <div className="grid grid-cols-3 gap-1 mb-1">
            {EXECUTION_OPTIONS.map(opt => (
              <button key={opt.value} onClick={() => setExecution(opt.value)} className={`${tap} py-2 ${execution === opt.value ? opt.on : off}`}>
                {opt.label}
              </button>
            ))}
          </div>

          {/* Outcome: what the pitch did */}
          <div className="grid grid-cols-6 gap-1 mb-1">
            {BALL_STRIKE_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => chooseOutcome(opt.value)}
                className={`${tap} py-2 ${ballOrStrike === opt.value ? opt.on : off}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* In play: contact type + out/safe. With 2 strikes and a foul, Bunt becomes "Foul Bunt (K)". */}
          <div className="grid grid-cols-6 gap-1 mb-1.5">
            {CONTACT_RESULTS.map(c => {
              const isFoulBunt = c.value === 'bunt' && foulBuntAllowed;
              const enabled = inPlay || isFoulBunt;
              const selected = inPlay ? contact === c.value : isFoulBunt && foulBunt;
              return (
                <button
                  key={c.value}
                  disabled={!enabled}
                  onClick={() => (isFoulBunt ? setFoulBunt(v => !v) : setContact(c.value))}
                  className={`${tap} py-2 ${selected ? 'bg-purple-600 text-white' : off} disabled:opacity-30`}
                >
                  {isFoulBunt ? 'Foul Bunt (K)' : c.label}
                </button>
              );
            })}
            <button
              disabled={!inPlay}
              onClick={() => setIsOut(true)}
              className={`${tap} py-2 font-semibold ${inPlay && isOut === true ? 'bg-green-600 text-white' : off} disabled:opacity-30`}
            >
              Out
            </button>
            <button
              disabled={!inPlay}
              onClick={() => setIsOut(false)}
              className={`${tap} py-2 font-semibold ${inPlay && isOut === false ? 'bg-red-600 text-white' : off} disabled:opacity-30`}
            >
              Safe/ Hit
            </button>
          </div>

          {/* Record (shows how the at-bat ends, if it does) + Undo; Undo asks before deleting */}
          {confirmingUndo ? (
            <UndoConfirm summary={undoSummary} onConfirm={handleUndo} onCancel={() => setConfirmUndoId(null)} />
          ) : (
          <div className="flex gap-1">
            <button
              onClick={handleRecordPitch}
              disabled={!canRecord || !canEdit}
              className={`flex-1 py-3.5 md:py-5 rounded-lg font-bold text-lg md:text-2xl transition-colors ${
                canRecord && canEdit ? 'bg-blue-600 text-white active:bg-blue-700' : 'bg-gray-300 text-gray-500'
              }`}
            >
              {isArchived ? 'Archived'
                : !isAuthenticated ? 'Login to Record'
                : inPlayIncomplete ? (contact === null ? 'Pick contact type' : 'Pick Out or Safe')
                : pitchEnds ? `Record · ${endLabel[pitchEnds]}` : 'Record'}
            </button>
            <button
              onClick={() => lastPitch && setConfirmUndoId(lastPitch.id)}
              disabled={!canEdit || !lastPitch}
              className="px-3 md:px-6 rounded-lg font-medium bg-gray-200 text-gray-700 disabled:opacity-50 text-xs md:text-sm leading-tight"
              title={lastPitch ? `Delete the last pitch: ${lastPitch.pitcher} ${lastPitch.pitchType}` : undefined}
            >
              Undo
              {lastPitch && (
                <span className="block text-[10px] md:text-xs text-gray-500 font-normal">
                  {lastPitch.pitcher !== pitcher ? `${lastPitch.pitcher[0]}. ` : ''}{lastPitch.pitchType}
                </span>
              )}
            </button>
          </div>
          )}
        </div>

        {/* Recent Pitches */}
        <div className="bg-white rounded-lg shadow p-2.5">
          <h2 className="text-xs font-medium text-gray-700 mb-1.5">Recent Pitches — Inning {inning} · {currentInningPitches.length}p</h2>
          {currentInningPitches.length === 0 ? (
            <p className="text-gray-400 text-xs">No pitches this inning</p>
          ) : (
            <div className="space-y-1">
              {currentInningPitches.slice(-5).reverse().map((pitch) => (
                <div key={pitch.id} className="text-xs bg-gray-50 rounded px-2 py-1">
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <button
                      onClick={() => canEdit && oppLineup.length > 0 && setPicking(pitch.id)}
                      className={`truncate text-left ${canEdit && oppLineup.length > 0 ? 'text-blue-700' : 'text-gray-500'}`}
                      title={canEdit ? 'Tap to change batter' : undefined}
                    >
                      {pitch.batterName || pitch.batterNumber ? spotLabel(pitch) : canEdit && oppLineup.length > 0 ? 'Set batter' : ''}
                    </button>
                    <span className="text-gray-400 shrink-0">
                      {walkedById.get(pitch.id) && `${walkedById.get(pitch.id)!.countBefore.balls}-${walkedById.get(pitch.id)!.countBefore.strikes}`}
                      {pitch.zone && ` · ${zoneTag(pitch.zone)}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">
                      {PITCH_TYPES.find(pt => pt.value === pitch.pitchType)?.label}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded ${
                      EXECUTION_OPTIONS.find(o => o.value === executionOf(pitch))!.badge
                    }`}>
                      {EXECUTION_OPTIONS.find(o => o.value === executionOf(pitch))!.short}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded ${
                      isStrike(pitch.ballOrStrike) ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {BALL_STRIKE_OPTIONS.find(o => o.value === pitch.ballOrStrike)?.short ?? pitch.ballOrStrike}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {pitch.result !== 'none' && (
                      <>
                        <span className="text-gray-500">{RESULTS.find(r => r.value === pitch.result)?.label ?? pitch.result}</span>
                        <span className={`px-1.5 py-0.5 rounded ${
                          pitch.isOut ? 'bg-purple-100 text-purple-700' : 'bg-orange-100 text-orange-700'
                        }`}>
                          {pitch.isOut ? 'OUT' : 'SAFE'}
                        </span>
                      </>
                    )}
                  </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>}

      </div>

      {editingLineup && (
        <LineupEditor
          title={editingLineup === 'us' ? 'Our Lineup' : `${activeSession?.opponent ?? 'Opponent'} Lineup`}
          lineup={editingLineup === 'us' ? ourLineup : oppLineup}
          roster={editingLineup === 'us' ? roster : []}
          copyFrom={lineupToCopy(editingLineup)}
          onSave={l => saveLineup(editingLineup, l)}
          onClose={() => setEditingLineup(null)}
        />
      )}

      {picking && mode === 'pitching' && (
        <BatterPicker
          title={picking === 'current' ? 'Who is batting?' : 'Change batter on this pitch'}
          lineup={oppLineup}
          current={picking === 'current' ? oppSpot : pitches.find(p => p.id === picking)?.lineupSpot}
          onPick={i => {
            if (picking === 'current') setManualOppSpot(i);
            else update(picking, batterUpdate(oppLineup, i) as unknown as Partial<Pitch>);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
