import { useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Bell, BellRing, Calendar, Clock, Plus, Trash2, Trophy, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { clipText, makeId } from '../lib/validation.ts';
import {
  GAME_TITLES,
  TEAM_COLOR_PRESETS,
  type FixtureDoc,
  type GameTitle,
  type TournamentDoc,
  type UserPublic,
} from '../types.ts';
import { TeamCrest } from './BrandMark.tsx';

interface FixturesViewProps {
  currentUser: UserPublic | null;
  isAdmin: boolean;
  fixtures: FixtureDoc[];
  tournaments: TournamentDoc[];
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function FixturesView({
  currentUser,
  isAdmin,
  fixtures,
  tournaments,
  onRequireAuth,
  onToast,
}: FixturesViewProps) {
  const [tab, setTab] = useState<'upcoming' | 'live' | 'finished'>('upcoming');
  const [gameFilter, setGameFilter] = useState<'All' | GameTitle>('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [scoreModal, setScoreModal] = useState<FixtureDoc | null>(null);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());

  // Create form state
  const [p1Name, setP1Name] = useState('');
  const [p1Team, setP1Team] = useState('Real Madrid');
  const [p1Color, setP1Color] = useState('#F8FAFC');
  const [p2Name, setP2Name] = useState('');
  const [p2Team, setP2Team] = useState('Barcelona');
  const [p2Color, setP2Color] = useState('#2563EB');
  const [game, setGame] = useState<GameTitle>('eFootball');
  const [tournamentId, setTournamentId] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [matchDate, setMatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [matchTime, setMatchTime] = useState('21:00');
  const [saving, setSaving] = useState(false);

  // Score modal state
  const [score1, setScore1] = useState(0);
  const [score2, setScore2] = useState(0);
  const [nextStatus, setNextStatus] = useState<'upcoming' | 'live' | 'finished'>('live');

  const filtered = fixtures.filter((f) => {
    if (f.status !== tab) return false;
    if (gameFilter !== 'All' && f.game !== gameFilter) return false;
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const cleanP1 = clipText(p1Name || currentUser.displayName, 50);
    const cleanP2 = clipText(p2Name, 50);
    if (!cleanP2) {
      onToast('Enter Player 2 name.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = makeId('fix');
      const selectedCup = tournaments.find((t) => t.id === tournamentId);
      await setDoc(doc(db, 'fixtures', id), {
        creatorId: currentUser.uid,
        player1Name: cleanP1,
        player1Team: clipText(p1Team, 40) || 'Home FC',
        player1Color: p1Color,
        player2Name: cleanP2,
        player2Team: clipText(p2Team, 40) || 'Away FC',
        player2Color: p2Color,
        game,
        tournamentId: selectedCup ? selectedCup.id : '',
        tournamentName: clipText(selectedCup ? selectedCup.title : tournamentName, 80),
        matchDate: clipText(matchDate, 20),
        matchTime: clipText(matchTime, 10),
        status: 'upcoming',
        score1: 0,
        score2: 0,
        remindersCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setP1Name('');
      setP2Name('');
      setTournamentId('');
      setTournamentName('');
      setTab('upcoming');
      onToast('Fixture published!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'fixtures');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReminder = async (fixture: FixtureDoc) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const remRef = doc(db, 'fixtures', fixture.id, 'reminders', currentUser.uid);
    const fixRef = doc(db, 'fixtures', fixture.id);
    try {
      const snap = await getDoc(remRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(remRef);
        batch.update(fixRef, {
          remindersCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setRemindedIds((prev) => {
          const next = new Set(prev);
          next.delete(fixture.id);
          return next;
        });
        onToast('Reminder removed.', 'info');
      } else {
        batch.set(remRef, {
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(fixRef, {
          remindersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setRemindedIds((prev) => new Set(prev).add(fixture.id));
        onToast('Match reminder set!', 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `fixtures/${fixture.id}/reminders`);
    }
  };

  const openScoreModal = (fixture: FixtureDoc) => {
    setScoreModal(fixture);
    setScore1(fixture.score1);
    setScore2(fixture.score2);
    setNextStatus(fixture.status === 'upcoming' ? 'live' : fixture.status);
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreModal || !currentUser) return;
    setSaving(true);
    try {
      const safeS1 = Math.max(0, Math.min(99, Math.floor(Number(score1) || 0)));
      const safeS2 = Math.max(0, Math.min(99, Math.floor(Number(score2) || 0)));
      await updateDoc(doc(db, 'fixtures', scoreModal.id), {
        score1: safeS1,
        score2: safeS2,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setScoreModal(null);
      setTab(nextStatus);
      onToast(nextStatus === 'finished' ? 'Final result published!' : 'Match score updated!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `fixtures/${scoreModal.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (fixture: FixtureDoc) => {
    try {
      await deleteDoc(doc(db, 'fixtures', fixture.id));
      onToast('Fixture deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `fixtures/${fixture.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
            Match Day Fixtures
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Publish Player vs Player fixtures, set reminders, and post full-time scores.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            setCreateOpen(true);
          }}
          className="min-h-[46px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Fixture
        </button>
      </div>

      {/* Segmented Tabs + Game Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-md w-full">
          {([
            ['upcoming', 'Upcoming'],
            ['live', 'Live'],
            ['finished', 'Results'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                tab === key ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value as 'All' | GameTitle)}
          aria-label="Filter fixtures by game"
          className="h-11 rounded-xl bg-[#0D1330] border border-blue-500/20 px-3.5 text-xs font-semibold text-white"
        >
          <option value="All" className="bg-[#0B112B]">All Games</option>
          {GAME_TITLES.map((g) => (
            <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="lega-surface rounded-2xl p-10 text-center space-y-3">
          <Calendar className="h-10 w-10 text-blue-400 mx-auto opacity-80" />
          <h2 className="font-display text-2xl font-bold text-white">
            No {tab === 'finished' ? 'match results' : `${tab} fixtures`} yet
          </h2>
          <p className="text-sm text-slate-400 max-w-sm mx-auto">
            Create a match card with Player 1 vs Player 2, teams, date, and kickoff time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((f) => {
            const canManage = isAdmin || (currentUser?.uid === f.creatorId && f.status !== 'finished');
            const isReminded = remindedIds.has(f.id);
            return (
              <div key={f.id} className="lega-surface rounded-2xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-gradient-to-r from-purple-900/50 via-blue-900/40 to-transparent border-b border-blue-500/15 flex items-center justify-between text-xs">
                  <span className="font-bold text-purple-200">{f.game}</span>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${f.status === 'live' ? 'text-red-400' : f.status === 'finished' ? 'text-slate-300' : 'text-blue-300'}`}>
                      {f.status === 'finished' ? 'FT' : f.status === 'live' ? 'LIVE' : 'Scheduled'}
                    </span>
                    {(isAdmin || currentUser?.uid === f.creatorId) && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(f)}
                        className="text-slate-500 hover:text-red-400 cursor-pointer"
                        aria-label="Delete fixture"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5 flex-1 space-y-4">
                  <div className="grid grid-cols-3 items-center gap-3 text-center">
                    <div className="flex flex-col items-center gap-2 min-w-0">
                      <TeamCrest name={f.player1Team} color={f.player1Color} size="md" />
                      <div className="min-w-0 w-full">
                        <div className="text-sm font-bold text-white truncate">{f.player1Team}</div>
                        <div className="text-xs text-slate-400 truncate">{f.player1Name}</div>
                      </div>
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      {f.status === 'upcoming' ? (
                        <span className="font-display text-3xl font-extrabold text-slate-200">VS</span>
                      ) : (
                        <div className="font-mono-num text-3xl font-extrabold text-white tracking-wider">
                          {f.score1} - {f.score2}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-center gap-2 min-w-0">
                      <TeamCrest name={f.player2Team} color={f.player2Color} size="md" />
                      <div className="min-w-0 w-full">
                        <div className="text-sm font-bold text-white truncate">{f.player2Team}</div>
                        <div className="text-xs text-slate-400 truncate">{f.player2Name}</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-blue-400" />
                      {f.matchDate}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-purple-400" />
                      {f.matchTime}
                    </span>
                    {f.tournamentName && (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                        <Trophy className="h-3.5 w-3.5" />
                        {f.tournamentName}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2 pt-1">
                    {f.status === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => void handleToggleReminder(f)}
                        className={`flex-1 min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          isReminded
                            ? 'bg-purple-600/30 border border-purple-400 text-purple-100'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {isReminded ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                        {isReminded ? 'Reminder Set' : 'Set Reminder'}
                        {f.remindersCount > 0 && <span className="font-mono-num">({f.remindersCount})</span>}
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openScoreModal(f)}
                        className="flex-1 min-h-[42px] rounded-xl bg-[#111A42] hover:bg-[#19255C] border border-blue-500/25 text-xs font-bold text-white cursor-pointer"
                      >
                        Update Score
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Fixture Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="lega-surface rounded-2xl p-5 sm:p-6 max-w-lg w-full space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Publish Match Fixture</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2 p-3 rounded-xl bg-[#070B1E] border border-blue-500/15">
                <div className="flex items-center gap-2">
                  <TeamCrest name={p1Team} color={p1Color} size="sm" />
                  <span className="text-xs font-bold text-blue-300">Player 1</span>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  placeholder={currentUser?.displayName || 'Player 1 name'}
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={p1Team}
                  onChange={(e) => setP1Team(e.target.value)}
                  placeholder="Team name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <div className="flex gap-1.5 flex-wrap">
                  {TEAM_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setP1Color(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full cursor-pointer ${p1Color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#070B1E]' : ''}`}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2 p-3 rounded-xl bg-[#070B1E] border border-purple-500/15">
                <div className="flex items-center gap-2">
                  <TeamCrest name={p2Team} color={p2Color} size="sm" />
                  <span className="text-xs font-bold text-purple-300">Player 2</span>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  required
                  value={p2Name}
                  onChange={(e) => setP2Name(e.target.value)}
                  placeholder="Opponent name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={p2Team}
                  onChange={(e) => setP2Team(e.target.value)}
                  placeholder="Team name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <div className="flex gap-1.5 flex-wrap">
                  {TEAM_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setP2Color(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full cursor-pointer ${p2Color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#070B1E]' : ''}`}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={game}
                onChange={(e) => setGame(e.target.value as GameTitle)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                {GAME_TITLES.map((g) => (
                  <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
                ))}
              </select>
              <select
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                <option value="" className="bg-[#0B112B]">Friendly / Custom Cup</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0B112B]">{t.title}</option>
                ))}
              </select>
            </div>

            {!tournamentId && (
              <input
                type="text"
                maxLength={80}
                value={tournamentName}
                onChange={(e) => setTournamentName(e.target.value)}
                placeholder="Tournament or league label (optional)"
                className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={matchDate}
                onChange={(e) => setMatchDate(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
              <input
                type="time"
                value={matchTime}
                onChange={(e) => setMatchTime(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            </div>

            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-bold text-white cursor-pointer"
              >
                {saving ? 'Publishing...' : 'Publish Fixture'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Update Score Modal */}
      {scoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleSaveScore(e)} className="lega-surface rounded-2xl p-5 max-w-sm w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Update Match Score</h2>
              <button type="button" onClick={() => setScoreModal(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 items-center gap-3 text-center">
              <div>
                <div className="text-xs font-semibold text-white truncate mb-2">{scoreModal.player1Team}</div>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={score1}
                  onChange={(e) => setScore1(Number(e.target.value))}
                  className="w-full h-14 rounded-xl bg-[#070B1E] border border-blue-500/30 text-center font-mono-num text-2xl font-bold text-white"
                />
              </div>
              <span className="font-display text-2xl font-bold text-slate-400 pt-5">-</span>
              <div>
                <div className="text-xs font-semibold text-white truncate mb-2">{scoreModal.player2Team}</div>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={score2}
                  onChange={(e) => setScore2(Number(e.target.value))}
                  className="w-full h-14 rounded-xl bg-[#070B1E] border border-purple-500/30 text-center font-mono-num text-2xl font-bold text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['upcoming', 'Upcoming'],
                ['live', 'Live'],
                ['finished', 'Full Time'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setNextStatus(key)}
                  className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                    nextStatus === key ? 'bg-blue-600 text-white' : 'bg-[#070B1E] text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setScoreModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white cursor-pointer">
                Save Score
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
